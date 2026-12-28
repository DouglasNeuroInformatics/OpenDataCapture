import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import { ConfigService, InjectPrismaClient, LoggingService } from '@douglasneuroinformatics/libnest';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { getSeriesInstrumentItems } from '@opendatacapture/instrument-utils';
import type { ScalarInstrumentInternal } from '@opendatacapture/runtime-core';
import type { RemoteAssignment } from '@opendatacapture/schemas/assignment';
import { $Json } from '@opendatacapture/schemas/core';
import type { Json } from '@opendatacapture/schemas/core';

import { AssignmentsService } from '@/assignments/assignments.service';
import type { RuntimePrismaClient } from '@/core/prisma';
import { MAX_TRANSACTION_DURATION_MILLISECONDS } from '@/core/transactions';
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
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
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

    const outstandingAssignments = await this.deleteStaleRemoteAssignments(remoteAssignments);

    for (const assignment of outstandingAssignments) {
      if (assignment.status === 'OUTSTANDING') {
        continue;
      }
      // A failure for one assignment must not prevent the others from being synchronized. The status
      // is left untouched so the assignment is retried on the next interval.
      try {
        await this.recordOutcome(assignment);
        await this.deleteRemoteAssignment(assignment.id);
      } catch (err) {
        this.loggingService.error(
          new Error(`Failed to synchronize remote assignment with ID: ${assignment.id}`, { cause: err })
        );
      }
    }
  }

  /**
   * A failure is logged rather than thrown, since the gateway may have deleted the copy even so, as
   * when its reply is lost. If it did not, it lists the copy on the next pass, which deletes it.
   */
  private async deleteRemoteAssignment(id: string): Promise<void> {
    try {
      await this.gatewayService.deleteRemoteAssignment(id);
      this.loggingService.log(`Deleted remote assignment with ID: ${id}`);
    } catch (err) {
      this.loggingService.error(new Error(`Failed to delete remote assignment with ID: ${id}`, { cause: err }));
    }
  }

  /**
   * Delete from the gateway every copy whose assignment is not outstanding here, and return the rest.
   * Where an earlier pass recorded the status but failed to delete the copy, importing it again would
   * store its answers twice. Where the row is gone, because the subject was force-deleted or a create
   * stored the copy but still failed, it can never be imported: the private key its submission is
   * encrypted to was deleted with the row, so left alone its link would keep collecting answers that
   * are then lost.
   */
  private async deleteStaleRemoteAssignments(remoteAssignments: RemoteAssignment[]): Promise<RemoteAssignment[]> {
    const outstandingIds = new Set(
      await this.assignmentsService.findOutstandingIds(remoteAssignments.map(({ id }) => id))
    );
    for (const { id } of remoteAssignments) {
      if (!outstandingIds.has(id)) {
        await this.deleteRemoteAssignment(id);
      }
    }
    return remoteAssignments.filter(({ id }) => outstandingIds.has(id));
  }

  /** Creates the session and records of what was submitted. */
  private async importSubmission(
    remoteAssignment: RemoteAssignment,
    submittedAt: Date,
    transaction: Pick<RuntimePrismaClient, 'instrumentRecord' | 'session'>
  ) {
    if (!remoteAssignment.encryptedData) {
      throw new Error(`Data is undefined for submitted remote assignment with id '${remoteAssignment.id}'`);
    } else if (!remoteAssignment.symmetricKey) {
      throw new Error(`Field 'symmetricKey' is null for submitted remote assignment with id '${remoteAssignment.id}'`);
    }

    const assignment = await this.assignmentsService.findById(remoteAssignment.id);
    const instrument = await this.instrumentsService.findById(assignment.instrumentId);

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
      { requireExistingSubjects: true, transaction }
    );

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
        await this.instrumentRecordsService.create(
          {
            assignmentId: assignment.id,
            data,
            date: submittedAt,
            groupId: assignment.groupId ?? undefined,
            instrumentId,
            // Preserve which series orchestrated this remote collection in the record's metadata
            seriesInstrumentId: instrument.kind === 'SERIES' ? instrument.id : undefined,
            sessionId: session.id,
            subjectId: assignment.subjectId
          },
          { transaction }
        );
      } catch (err) {
        this.loggingService.error({ instrumentId, message: 'Failed to create instrument record' });
        throw err;
      }
    }
  }

  /**
   * Imports what was submitted, if anything, and records the status, or does neither. So a pass cut
   * short leaves nothing here that the next would import again, and of two that import the same
   * assignment, as when an abandoned one is still running, only one can store anything.
   */
  private async recordOutcome(remoteAssignment: RemoteAssignment): Promise<void> {
    const { completedAt, id, status } = remoteAssignment;
    const recordsDate = this.resolveRecordsDate(remoteAssignment);
    await this.prismaClient.$transaction(
      async (transaction) => {
        if (recordsDate) {
          await this.importSubmission(remoteAssignment, recordsDate, transaction);
        }
        await this.assignmentsService.updateStatusById(id, { completedAt, recordsDate, status }, { transaction });
      },
      { timeout: MAX_TRANSACTION_DURATION_MILLISECONDS }
    );
    this.loggingService.log(`Recorded status '${status}' of assignment with ID: ${id}`);
  }

  /** The date to give the records of what was submitted, or null when there is nothing to import. */
  private resolveRecordsDate({
    completedAt,
    createdAt,
    encryptedData,
    id,
    lastSubmittedAt,
    status
  }: RemoteAssignment): Date | null {
    if (status === 'COMPLETE') {
      if (!completedAt) {
        throw new Error(`Field 'completedAt' is null for completed remote assignment with id '${id}'`);
      }
      return completedAt;
    }
    // The items of a series submitted before the link expired are imported as those of one that ended
    // early. If none has been since the gateway began to record when, only the date of the link is known.
    return status === 'EXPIRED' && encryptedData ? (lastSubmittedAt ?? createdAt) : null;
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
