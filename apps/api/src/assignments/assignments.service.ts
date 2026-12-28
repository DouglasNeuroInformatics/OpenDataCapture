import crypto from 'node:crypto';
import type { webcrypto } from 'node:crypto';

import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import { ConfigService, InjectModel, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import { $CreateAssignmentData, isAssignmentOpen } from '@opendatacapture/schemas/assignment';
import type {
  $BulkAssignmentPreflightData,
  $CreateBulkAssignmentsData,
  $UpdateAssignmentData,
  Assignment,
  BulkAssignmentFailure,
  BulkAssignmentIssue,
  BulkAssignmentPreflightResult
} from '@opendatacapture/schemas/assignment';
import type { Language } from '@opendatacapture/schemas/core';
import { Prisma } from '@prisma/client';

import { AuditLogger } from '@/audit/audit.logger';
import { accessibleQuery, forcedAppSubject } from '@/auth/ability.utils';
import type { RuntimePrismaClient } from '@/core/prisma';
import type { EntityOperationOptions } from '@/core/types';
import { GatewayService } from '@/gateway/gateway.service';
import { InstrumentsService } from '@/instruments/instruments.service';

/**
 * How many assignments a batch prepares at once. Key generation is CPU-bound, so an unbounded
 * `Promise.all` over 500 subjects would hold the event loop for the whole batch and stall every
 * other request the process is serving.
 */
const BULK_KEYPAIR_CONCURRENCY = 16;

function chunk<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
}

@Injectable()
export class AssignmentsService {
  private readonly assignmentBaseUrl: string;

  constructor(
    @InjectModel('Assignment') private readonly assignmentModel: Model<'Assignment'>,
    @InjectModel('Group') private readonly groupModel: Model<'Group'>,
    @InjectModel('Subject') private readonly subjectModel: Model<'Subject'>,
    configService: ConfigService,
    private readonly auditLogger: AuditLogger,
    private readonly gatewayService: GatewayService,
    private readonly instrumentsService: InstrumentsService,
    private readonly loggingService: LoggingService
  ) {
    if (configService.get('NODE_ENV') === 'production') {
      const siteAddress = configService.getOrThrow('GATEWAY_SITE_ADDRESS');
      this.assignmentBaseUrl = siteAddress.origin;
    } else {
      const gatewayPort = configService.get('GATEWAY_DEV_SERVER_PORT');
      this.assignmentBaseUrl = `http://localhost:${gatewayPort}`;
    }
  }

  /**
   * Validate a whole batch without writing anything, so the client can show the user exactly what
   * is wrong before they commit. Returns the shape of the operation when it is clear, and throws
   * with every issue attached when it is not — a bulk operation is all-or-nothing, so there is no
   * such thing as a partially acceptable request.
   */
  async bulkPreflight(data: $BulkAssignmentPreflightData, currentUser: RequestUser) {
    const { subjectIds, timepoints } = await this.resolveBulkRequest(data, currentUser);
    return {
      assignmentCount: subjectIds.length * timepoints.length,
      subjectCount: subjectIds.length,
      timepointCount: timepoints.length
    } satisfies BulkAssignmentPreflightResult;
  }

  async create(
    { expiresAt, expiryTimeZone, groupId, instrumentId, language, redirectUrl, subjectId }: $CreateAssignmentData,
    currentUser: RequestUser
  ): Promise<Assignment> {
    if (groupId) {
      await this.resolveBulkRequest(
        { allowDuplicates: true, groupId, subjectIds: [subjectId], timepoints: [{ expiresAt, instrumentId }] },
        currentUser
      );
    } else if (!currentUser.ability.can('create', forcedAppSubject('Assignment', { groupId: null }))) {
      throw new ForbiddenException('Insufficient permissions to create an assignment outside a group');
    } else if ((await this.instrumentsService.findUnassignableIds([instrumentId])).length > 0) {
      throw new UnprocessableEntityException({
        code: 'BULK_ASSIGNMENT_REFUSED',
        issues: [{ instrumentIds: [instrumentId], kind: 'INSTRUMENT_UNAVAILABLE' }]
      } satisfies BulkAssignmentFailure);
    }
    const { assignment, publicKey } = await this.stageAssignment({
      expiresAt,
      expiryTimeZone,
      groupId,
      instrumentId,
      language,
      redirectUrl,
      subjectId
    });
    try {
      await this.gatewayService.createRemoteAssignment(assignment, publicKey);
    } catch (err) {
      await this.assignmentModel.delete({ where: { id: assignment.id } });
      throw err;
    }
    await this.auditLogger.log('CREATE', 'ASSIGNMENT', { groupId: groupId ?? null, userId: currentUser.id });
    return assignment;
  }

  /**
   * Create one assignment per subject per timepoint, or none at all.
   *
   * The checks preflight ran are repeated here rather than trusted: preflight is advisory and a
   * conflicting assignment can appear between the user reviewing the batch and submitting it. If
   * anything fails — validation, staging, or the gateway — every row staged by this call is deleted
   * and the caller is told what was wrong, leaving the instance exactly as it was.
   */
  async createBulk(data: $CreateBulkAssignmentsData, currentUser: RequestUser): Promise<Assignment[]> {
    const { groupId, subjectIds, timepoints } = await this.resolveBulkRequest(data, currentUser);

    const staged: { assignment: Assignment; publicKey: webcrypto.CryptoKey }[] = [];
    try {
      // Bounded concurrency: key generation is CPU-bound, and a 500-subject batch spawning every
      // keypair at once would starve the event loop for the rest of the process.
      for (const batch of chunk(
        timepoints.flatMap((timepoint) => {
          return subjectIds.map((subjectId) => ({ ...timepoint, subjectId }));
        }),
        BULK_KEYPAIR_CONCURRENCY
      )) {
        staged.push(
          ...(await Promise.all(
            batch.map((row) => this.stageAssignment({ ...row, groupId, redirectUrl: data.redirectUrl }))
          ))
        );
      }
      await this.gatewayService.createRemoteAssignments(staged);
    } catch (err) {
      await this.discardStagedAssignments(staged);
      throw err;
    }

    await this.auditLogger.log('CREATE', 'ASSIGNMENT', {
      groupId,
      metadata: {
        createdCount: String(staged.length),
        mode: 'BULK',
        requestedCount: String(subjectIds.length * timepoints.length)
      },
      userId: currentUser.id
    });
    return staged.map(({ assignment }) => assignment);
  }

  async deleteBulk(ids: string[], currentUser: RequestUser) {
    const assignments = await this.assignmentModel.findMany({
      where: {
        AND: [accessibleQuery(currentUser.ability, 'delete', 'Assignment')],
        id: { in: ids },
        // One that expired with part of a series submitted has records, which keep their link to it.
        OR: [
          { status: 'OUTSTANDING' },
          { OR: [{ recordsDate: null }, { recordsDate: { isSet: false } }], status: 'EXPIRED' }
        ]
      }
    });

    const deleted: typeof assignments = [];
    const failedIds: string[] = [];

    for (const assignment of assignments) {
      try {
        if (assignment.status === 'OUTSTANDING') {
          await this.gatewayService.deleteRemoteAssignment(assignment.id);
        }
        // Fails for one whose answers were imported since it was read above.
        await this.assignmentModel.delete({ where: { id: assignment.id, status: assignment.status } });
        deleted.push(assignment);
      } catch (err) {
        this.loggingService.error(new Error(`Failed to delete assignment ${assignment.id}`, { cause: err }));
        failedIds.push(assignment.id);
      }
    }

    // One entry per assignment, as for an emailed link, so the log says which ones were deleted.
    for (const { groupId, id } of deleted) {
      await this.auditLogger.log('DELETE', 'ASSIGNMENT', {
        groupId: groupId ?? null,
        metadata: { assignmentId: id },
        userId: currentUser.id
      });
    }

    return { deletedCount: deleted.length, failedIds };
  }

  async find(
    { groupId, subjectId }: { groupId?: string; subjectId?: string } = {},
    { ability }: EntityOperationOptions = {}
  ): Promise<Assignment[]> {
    return this.assignmentModel.findMany({
      where: {
        AND: [accessibleQuery(ability, 'read', 'Assignment'), { groupId, subjectId }]
      }
    });
  }

  async findById(id: string, { ability }: EntityOperationOptions = {}) {
    const assignment = await this.assignmentModel.findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'Assignment')], id }
    });
    if (!assignment) {
      throw new NotFoundException(`Failed to find assignment with ID: ${id}`);
    }
    return assignment;
  }

  /**
   * Which of the given ids name an outstanding assignment. Unscoped, like `updateStatusById`: the
   * gateway synchronizer asks with no user behind the request, to find the gateway copies to delete.
   */
  async findOutstandingIds(ids: string[]): Promise<string[]> {
    const assignments = await this.assignmentModel.findMany({
      select: { id: true },
      where: { id: { in: ids }, status: 'OUTSTANDING' }
    });
    return assignments.map(({ id }) => id);
  }

  /**
   * The private key a completed assignment's data is encrypted to. Every other query omits the keypair
   * (see `PrismaModuleOptionsFactory`), so this is the only way to read it: used by the gateway
   * synchronizer to decrypt a submission, and never to be returned to a client.
   */
  async findPrivateKeyById(id: string): Promise<Uint8Array> {
    const { encryptionKeyPair } = await this.assignmentModel.findUniqueOrThrow({
      select: { encryptionKeyPair: { select: { privateKey: true } } },
      where: { id }
    });
    return encryptionKeyPair.privateKey;
  }

  async updateById(id: string, data: $UpdateAssignmentData, currentUser: RequestUser) {
    const where = { AND: [accessibleQuery(currentUser.ability, 'update', 'Assignment')], id };
    const storedAssignment = await this.assignmentModel.findFirst({ select: { status: true }, where });
    if (!storedAssignment) {
      throw new NotFoundException(`Failed to find assignment with ID: ${id}`);
    } else if (storedAssignment.status !== 'OUTSTANDING') {
      throw this.notOutstandingConflict(id);
    }
    if (data.status === 'CANCELED') {
      await this.gatewayService.deleteRemoteAssignment(id);
    }
    const assignment = await this.assignmentModel
      .update({ data, where: { ...where, status: 'OUTSTANDING' } })
      .catch((err: unknown) => {
        // P2025 is "no record matched the where clause": it was outstanding when read above, so its
        // answers were imported meanwhile, or another request canceled or deleted it.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
          throw this.notOutstandingConflict(id);
        }
        throw err;
      });
    await this.auditLogger.log('UPDATE', 'ASSIGNMENT', { groupId: assignment.groupId, userId: currentUser.id });
    return assignment;
  }

  /**
   * Used by the gateway internal system. Fails for an assignment that is not outstanding, as when it
   * was canceled meanwhile, so that the transaction this is part of stores nothing for it.
   */
  async updateStatusById(
    id: string,
    { completedAt, recordsDate, status }: Pick<Assignment, 'completedAt' | 'recordsDate' | 'status'>,
    { transaction }: { transaction?: Pick<RuntimePrismaClient, 'assignment'> } = {}
  ) {
    return (transaction?.assignment ?? this.assignmentModel).update({
      data: {
        completedAt,
        recordsDate,
        status
      },
      where: {
        id,
        status: 'OUTSTANDING'
      }
    });
  }

  /** Remove rows staged by a failed batch. Best effort — a cleanup failure must not mask the cause. */
  private async discardStagedAssignments(staged: { assignment: Assignment }[]): Promise<void> {
    if (staged.length === 0) {
      return;
    }
    try {
      await this.assignmentModel.deleteMany({
        where: { id: { in: staged.map(({ assignment }) => assignment.id) } }
      });
    } catch (err) {
      this.loggingService.error(new Error('Failed to roll back staged bulk assignments', { cause: err }));
    }
  }

  private notOutstandingConflict(id: string) {
    return new ConflictException(`Assignment with ID '${id}' is no longer outstanding`);
  }

  /**
   * Every authorization and validity check a grouped assignment depends on, in one place so
   * preflight, bulk create and single create cannot drift apart. Throws with all issues attached;
   * returns the resolved request when there are none.
   */
  private async resolveBulkRequest(
    { allowDuplicates, groupId, subjectIds, timepoints }: $BulkAssignmentPreflightData,
    { ability }: RequestUser
  ) {
    // A group the caller cannot read is indistinguishable from one that does not exist.
    const group = await this.groupModel.findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'Group')], id: groupId }
    });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${groupId}`);
    }
    if (!ability.can('create', forcedAppSubject('Assignment', { groupId }))) {
      throw new ForbiddenException('Insufficient permissions to create assignments for this group');
    }

    const issues: BulkAssignmentIssue[] = [];

    // The group's own opt-in list is the authority: an instrument existing is not permission to
    // assign it here. An archived series stays on that list, so it can be unarchived without every
    // group opting back in, and is refused separately, as is a file instrument, which the group may
    // still administer in person.
    const accessibleInstrumentIds = new Set(group.accessibleInstrumentIds);
    const instrumentIds = timepoints.map(({ instrumentId }) => instrumentId);
    const unassignableInstrumentIds = new Set(
      await this.instrumentsService.findUnassignableIds(instrumentIds.filter((id) => accessibleInstrumentIds.has(id)))
    );
    const unavailableInstrumentIds = [
      ...new Set(instrumentIds.filter((id) => !accessibleInstrumentIds.has(id) || unassignableInstrumentIds.has(id)))
    ];
    if (unavailableInstrumentIds.length > 0) {
      issues.push({ instrumentIds: unavailableInstrumentIds, kind: 'INSTRUMENT_UNAVAILABLE' });
    }

    const availableSubjects = await this.subjectModel.findMany({
      select: { id: true },
      where: {
        AND: [accessibleQuery(ability, 'read', 'Subject')],
        groupIds: { has: groupId },
        id: { in: subjectIds }
      }
    });
    const availableSubjectIds = new Set(availableSubjects.map(({ id }) => id));
    const unavailableSubjectIds = subjectIds.filter((id) => !availableSubjectIds.has(id));
    if (unavailableSubjectIds.length > 0) {
      issues.push({ kind: 'SUBJECT_UNAVAILABLE', subjectIds: unavailableSubjectIds });
    }

    // A conflict is an assignment this group already has open for the same subject and instrument —
    // reassigning would give the participant two live links to the same instrument. The caller may accept that, but only by saying so explicitly.
    if (!allowDuplicates && unavailableInstrumentIds.length === 0 && unavailableSubjectIds.length === 0) {
      const outstanding = await this.assignmentModel.findMany({
        select: { expiresAt: true, expiryTimeZone: true, instrumentId: true, status: true, subjectId: true },
        where: {
          groupId,
          instrumentId: { in: instrumentIds },
          status: 'OUTSTANDING',
          subjectId: { in: subjectIds }
        }
      });
      const existing = outstanding.filter(isAssignmentOpen);
      if (existing.length > 0) {
        issues.push({
          conflicts: existing.map(({ instrumentId, subjectId }) => ({ instrumentId, subjectId })),
          kind: 'CONFLICT'
        });
      }
    }

    if (issues.length > 0) {
      throw new UnprocessableEntityException({
        code: 'BULK_ASSIGNMENT_REFUSED',
        issues
      } satisfies BulkAssignmentFailure);
    }
    return { groupId, subjectIds, timepoints };
  }

  /** Create the Mongo row and keypair for a single assignment. */
  private async stageAssignment({
    expiresAt,
    expiryTimeZone,
    groupId,
    instrumentId,
    language,
    redirectUrl,
    subjectId
  }: {
    expiresAt: Date;
    expiryTimeZone?: string;
    groupId?: null | string;
    instrumentId: string;
    language?: Language;
    redirectUrl?: string;
    subjectId: string;
  }): Promise<{ assignment: Assignment; publicKey: webcrypto.CryptoKey }> {
    const { privateKey, publicKey } = await HybridCrypto.generateKeyPair();
    const id = crypto.randomUUID();
    const link = `${this.assignmentBaseUrl}/assignments/${id}`;
    const assignment = await this.assignmentModel.create({
      data: {
        encryptionKeyPair: {
          privateKey: Buffer.from(await HybridCrypto.serializePrivateKey(privateKey)),
          publicKey: Buffer.from(await HybridCrypto.serializePublicKey(publicKey))
        },
        expiresAt,
        expiryTimeZone,
        group: groupId ? { connect: { id: groupId } } : undefined,
        id,
        instrument: { connect: { id: instrumentId } },
        redirectUrl,
        status: 'OUTSTANDING',
        subject: { connect: { id: subjectId } },
        // The language is named on the link only when the assignment is created: a link left
        // without one is one the subject's own browser decides, and nothing later — an email
        // written in another language included — overrides that.
        url: language ? `${link}?lang=${language}` : link
      }
    });
    return { assignment, publicKey };
  }
}
