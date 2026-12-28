import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import { ConfigService, LoggingService } from '@douglasneuroinformatics/libnest';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { getSeriesInstrumentItems } from '@opendatacapture/instrument-utils';
import type { ScalarInstrumentInternal } from '@opendatacapture/runtime-core';
import type { RemoteAssignment } from '@opendatacapture/schemas/assignment';
import { $Json } from '@opendatacapture/schemas/core';
import type { Json } from '@opendatacapture/schemas/core';

import { AssignmentsService } from '@/assignments/assignments.service';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SessionsService } from '@/sessions/sessions.service';
import { SetupService } from '@/setup/setup.service';

import { GatewayService } from './gateway.service';

const SYNC_TIMEOUT = 300_000;

@Injectable()
export class GatewaySynchronizer implements OnApplicationBootstrap, OnApplicationShutdown {
  private isStopped = false;
  private nextSyncTimer?: NodeJS.Timeout;
  private pendingSync?: Promise<void>;
  private readonly refreshInterval: number;

  constructor(
    configService: ConfigService,
    private readonly assignmentsService: AssignmentsService,
    private readonly gatewayService: GatewayService,
    private readonly instrumentsService: InstrumentsService,
    private readonly instrumentRecordsService: InstrumentRecordsService,
    private readonly loggingService: LoggingService,
    private readonly sessionsService: SessionsService,
    private readonly setupService: SetupService
  ) {
    this.refreshInterval = configService.get('GATEWAY_REFRESH_INTERVAL');
  }

  onApplicationBootstrap() {
    this.scheduleNextSync();
  }

  async onApplicationShutdown() {
    this.isStopped = true;
    clearTimeout(this.nextSyncTimer);
    this.nextSyncTimer = undefined;
    await this.pendingSync;
  }

  async sync() {
    const setupState = await this.setupService.getState();
    if (!setupState.isSetup) {
      this.loggingService.log('Will not attempt synchronizing with gateway: app is not setup');
      return;
    }

    this.loggingService.log('Synchronizing with gateway...');

    // A failure here must not stop assignments from synchronizing: the two are independent, and
    // the next pass sends the state again.
    try {
      await this.gatewayService.updateRemoteSetupState({ activeLanguages: setupState.activeLanguages });
    } catch (err) {
      this.loggingService.error(new Error('Failed to Update Remote Setup State', { cause: err }));
    }

    let remoteAssignments: RemoteAssignment[];
    try {
      remoteAssignments = await this.gatewayService.fetchRemoteAssignments();
    } catch (err) {
      this.loggingService.error(new Error('Failed to Fetch Remote Assignments', { cause: err }));
      return;
    }

    const trackedAssignments = await this.deleteOrphanedRemoteAssignments(remoteAssignments);

    for (const assignment of trackedAssignments) {
      // A failure for one assignment must not prevent the others from being synchronized. The status
      // is left untouched so the assignment is retried on the next interval.
      try {
        let lastSubmittedAt: Date | null = null;
        if (assignment.status === 'OUTSTANDING') {
          continue;
        } else if (assignment.status === 'COMPLETE') {
          await this.handleAssignmentComplete(assignment);
          lastSubmittedAt = assignment.completedAt;
        } else if (assignment.status === 'EXPIRED' && assignment.encryptedData) {
          // The items of a series submitted before the link expired are imported as those of one that
          // ended early. If none has been since the gateway began to record when, only the date of the
          // link is known.
          lastSubmittedAt = assignment.lastSubmittedAt ?? assignment.createdAt;
          await this.importSubmission(assignment, lastSubmittedAt);
        } else {
          await this.gatewayService.deleteRemoteAssignment(assignment.id);
        }
        await this.assignmentsService.updateStatusById(assignment.id, {
          completedAt: assignment.completedAt,
          lastSubmittedAt,
          status: assignment.status
        });
      } catch (err) {
        this.loggingService.error(
          new Error(`Failed to synchronize remote assignment with ID: ${assignment.id}`, { cause: err })
        );
      }
    }
  }

  /**
   * Delete from the gateway every copy whose assignment no longer exists here, and return the rest.
   * A copy outlives its row when the subject is force-deleted, or when a create stored it on the
   * gateway but still failed. It can never be imported, because the private key its submission is
   * encrypted to was deleted with the row, so left alone its link would keep collecting answers that
   * are then lost.
   */
  private async deleteOrphanedRemoteAssignments(remoteAssignments: RemoteAssignment[]): Promise<RemoteAssignment[]> {
    const remoteIds = remoteAssignments.map(({ id }) => id);
    const existingIds = new Set(await this.assignmentsService.findExistingIds(remoteIds));
    const orphanedIds = remoteIds.filter((id) => !existingIds.has(id));
    for (const id of orphanedIds) {
      // Logged rather than thrown: the gateway returns the copy on every pass until it is gone, so
      // the next pass retries it without holding up the assignments that do have a row.
      try {
        await this.gatewayService.deleteRemoteAssignment(id);
        this.loggingService.log(`Deleted orphaned remote assignment with ID: ${id}`);
      } catch (err) {
        this.loggingService.error(
          new Error(`Failed to delete orphaned remote assignment with ID: ${id}`, { cause: err })
        );
      }
    }
    return remoteAssignments.filter(({ id }) => existingIds.has(id));
  }

  private async handleAssignmentComplete(remoteAssignment: RemoteAssignment) {
    if (!remoteAssignment.completedAt) {
      throw new Error(`Field 'completedAt' is null for completed remote assignment with id '${remoteAssignment.id}'`);
    }
    await this.importSubmission(remoteAssignment, remoteAssignment.completedAt);
  }

  /** Creates the session and records of what was submitted, then deletes the gateway's copy. */
  private async importSubmission(remoteAssignment: RemoteAssignment, submittedAt: Date) {
    if (!remoteAssignment.encryptedData) {
      throw new Error(`Data is undefined for submitted remote assignment with id '${remoteAssignment.id}'`);
    } else if (!remoteAssignment.symmetricKey) {
      throw new Error(`Field 'symmetricKey' is null for submitted remote assignment with id '${remoteAssignment.id}'`);
    }

    const assignment = await this.assignmentsService.findById(remoteAssignment.id);
    const instrument = await this.instrumentsService.findById(assignment.instrumentId);

    // Checked before anything is written: only the catch below deletes the session, so a throw
    // between creating it and that try would leave one behind on every synchronization pass.
    const cipherTexts: string[] = [];
    const symmetricKeys: string[] = [];
    let seriesItems: ScalarInstrumentInternal[] | undefined;

    if (instrument.kind === 'SERIES') {
      if (!(remoteAssignment.encryptedData.startsWith('$') && remoteAssignment.symmetricKey.startsWith('$'))) {
        throw new InternalServerErrorException('Malformed remote assignment for series instrument');
      }
      cipherTexts.push(...remoteAssignment.encryptedData.slice(1).split('$'));
      symmetricKeys.push(...remoteAssignment.symmetricKey.slice(1).split('$'));
      seriesItems = getSeriesInstrumentItems(instrument.content);
      // A series may end early (e.g. via `terminate`), so the submitted items are a non-empty
      // prefix of the series content: fewer records than items is valid, more is malformed.
      if (cipherTexts.length !== symmetricKeys.length) {
        throw new InternalServerErrorException(
          `Expected length of cypher texts '${cipherTexts.length}' to match length of symmetric keys '${symmetricKeys.length}'`
        );
      } else if (cipherTexts.length < 1 || cipherTexts.length > seriesItems.length) {
        throw new InternalServerErrorException(
          `Expected number of submitted series items '${cipherTexts.length}' to be between 1 and the series instrument content length '${seriesItems.length}'`
        );
      }
    } else if (remoteAssignment.encryptedData.includes('$') || remoteAssignment.symmetricKey.includes('$')) {
      throw new InternalServerErrorException('Malformed remote assignment for scalar instrument');
    } else {
      cipherTexts.push(remoteAssignment.encryptedData);
      symmetricKeys.push(remoteAssignment.symmetricKey);
    }

    // Creating the session enrols the subject in its group, so the group must never be the gateway's
    // copy: that would let the gateway give another group access to the subject.
    if ((remoteAssignment.groupId ?? null) !== assignment.groupId) {
      this.loggingService.error(
        `Gateway reported group '${remoteAssignment.groupId}' for assignment '${assignment.id}' in group '${assignment.groupId}'`
      );
    }

    // The subject exists while the assignment does. One force-deleted since the assignment was read
    // must fail this import, not be created again as an empty subject in the group.
    const session = await this.sessionsService.create(
      {
        date: submittedAt,
        groupId: assignment.groupId,
        subjectData: {
          id: assignment.subjectId
        },
        type: 'REMOTE'
      },
      { requireExistingSubjects: true }
    );

    const createdRecordIds: string[] = [];
    try {
      for (let i = 0; i < cipherTexts.length; i++) {
        const cipherText = cipherTexts[i]!;
        const symmetricKey = symmetricKeys[i]!;
        const instrumentId =
          instrument.kind === 'SERIES'
            ? this.instrumentsService.generateScalarInstrumentId({ internal: seriesItems![i]! })
            : instrument.id;
        let decryptedData: string;
        try {
          decryptedData = await HybridCrypto.decrypt({
            cipherText: Buffer.from(cipherText, 'base64'),
            privateKey: await HybridCrypto.deserializePrivateKey(
              await this.assignmentsService.findPrivateKeyById(assignment.id)
            ),
            symmetricKey: Buffer.from(symmetricKey, 'base64')
          });
        } catch (err) {
          this.loggingService.error({ instrumentId, message: 'Failed to decrypt data' });
          throw err;
        }

        let data: Json;
        try {
          data = await $Json.parseAsync(JSON.parse(decryptedData));
        } catch {
          this.loggingService.error({ instrumentId, message: 'Failed to parse decrypted data' });
          // The syntax error is left out because it quotes the text, which is the subject's answers.
          throw new Error('Decrypted data is not valid JSON');
        }

        try {
          const record = await this.instrumentRecordsService.create({
            assignmentId: assignment.id,
            data,
            date: submittedAt,
            groupId: assignment.groupId ?? undefined,
            instrumentId,
            // Preserve which series orchestrated this remote collection in the record's metadata
            seriesInstrumentId: instrument.kind === 'SERIES' ? instrument.id : undefined,
            sessionId: session.id,
            subjectId: assignment.subjectId
          });
          this.loggingService.log(`Created record with ID: ${record.id}`);
          createdRecordIds.push(record.id);
        } catch (err) {
          this.loggingService.error({ instrumentId, message: 'Failed to create instrument record' });
          throw err;
        }
      }
      await this.gatewayService.deleteRemoteAssignment(assignment.id);
    } catch (err) {
      this.loggingService.error(err);
      for (const id of createdRecordIds) {
        await this.instrumentRecordsService.deleteById(id);
        this.loggingService.log(`Deleted record with ID: ${id}`);
      }
      await this.sessionsService.deleteById(session.id);
      this.loggingService.log(`Deleted session with ID: ${session.id}`);
      throw err;
    }
  }

  /**
   * `refreshInterval` is the gap between passes, not a fixed period. A period would start a pass
   * while the previous one was still running: a fetch that outlasts the interval then accumulates
   * passes without bound, each holding a full assignment payload, until the process exhausts
   * memory.
   */
  private async runScheduledSync(): Promise<void> {
    const startedAt = Date.now();
    try {
      await this.syncWithTimeout();
      this.loggingService.log(`Done synchronizing with gateway in ${Date.now() - startedAt}ms`);
    } catch (err) {
      this.loggingService.error(
        new Error(`Gateway synchronization failed after ${Date.now() - startedAt}ms`, { cause: err })
      );
    } finally {
      if (!this.isStopped) {
        this.scheduleNextSync();
      }
    }
  }

  private scheduleNextSync(): void {
    this.nextSyncTimer = setTimeout(() => {
      this.pendingSync = this.runScheduledSync();
    }, this.refreshInterval);
  }

  /**
   * A pass that never settles would hold the loop forever, since the next pass is scheduled only
   * once the previous one finishes. Abandoning it gives up on that pass alone: whatever it left
   * unsynchronized keeps its status and is picked up by the next pass.
   */
  private async syncWithTimeout(): Promise<void> {
    const abandonedSync = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      abandonedSync.reject(new Error(`Gateway synchronization exceeded the maximum duration of ${SYNC_TIMEOUT}ms`));
    }, SYNC_TIMEOUT);
    try {
      await Promise.race([this.sync(), abandonedSync.promise]);
    } finally {
      clearTimeout(timer);
    }
  }
}
