import { ConfigService, getModelToken, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { BulkAssignmentFailure } from '@opendatacapture/schemas/assignment';
import type { Permissions } from '@opendatacapture/schemas/core';
import type { BasePermissionLevel } from '@opendatacapture/schemas/user';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { AbilityFactory } from '@/auth/ability.factory';
import { accessibleQuery, createAppAbility } from '@/auth/ability.utils';
import { GatewayService } from '@/gateway/gateway.service';
import { InstrumentsService } from '@/instruments/instruments.service';

import { AssignmentsService } from '../assignments.service';

const GROUP_ID = 'group-1';

/** What Prisma throws for a write whose `where` matches no row. */
const NO_MATCH_ERROR = new Prisma.PrismaClientKnownRequestError('No record was found', {
  clientVersion: '6',
  code: 'P2025'
});

const outstandingAssignment = (expiresAt: Date) => ({
  expiresAt,
  expiryTimeZone: 'America/Toronto',
  instrumentId: 'instrument-1',
  status: 'OUTSTANDING',
  subjectId: 'subject-1'
});

const futureDate = () => new Date(Date.now() + 86_400_000);

/**
 * A real ability rather than a stub: `accessibleQuery` calls into CASL's `accessibleBy`, so a
 * hand-rolled `can` would not survive contact with it. Permitting everything keeps each test on the
 * service's own group/subject/instrument scoping rather than on CASL itself.
 */
const permissiveUser = () => {
  return {
    ability: createAppAbility([{ action: 'manage', subject: 'all' }]),
    id: 'user-1'
  } as any;
};

/** The ability `AbilityFactory` builds at login, so group conditions are the ones production applies. */
const userAt = (
  basePermissionLevel: BasePermissionLevel,
  groupId = GROUP_ID,
  additionalPermissions: Permissions = []
) => {
  return {
    ability: new AbilityFactory({ verbose: vi.fn() } as any).createForPayload(
      {
        additionalPermissions,
        basePermissionLevel,
        groups: [{ id: groupId }],
        id: 'user-1'
      } as any,
      []
    ),
    id: 'user-1'
  } as any;
};

/** Can read (so the group resolves) but cannot create an assignment. */
const readOnlyUser = () => {
  return {
    ability: createAppAbility([{ action: 'read', subject: 'all' }]),
    id: 'user-1'
  } as any;
};

const request = (overrides: { [key: string]: any } = {}) => ({
  allowDuplicates: false,
  groupId: GROUP_ID,
  subjectIds: ['subject-1', 'subject-2'],
  timepoints: [{ expiresAt: futureDate(), instrumentId: 'instrument-1' }],
  ...overrides
});

/** The refusal body attached to an UnprocessableEntityException. */
const failureOf = async (promise: Promise<unknown>): Promise<BulkAssignmentFailure> => {
  try {
    await promise;
  } catch (err) {
    return (err as UnprocessableEntityException).getResponse() as BulkAssignmentFailure;
  }
  throw new Error('Expected the operation to be refused, but it resolved');
};

describe('AssignmentsService', () => {
  let assignmentsService: AssignmentsService;
  let assignmentModel: MockedInstance<Model<'Assignment'>>;
  let groupModel: MockedInstance<Model<'Group'>>;
  let subjectModel: MockedInstance<Model<'Subject'>>;
  let auditLogger: MockedInstance<AuditLogger>;
  let gatewayService: MockedInstance<GatewayService>;
  let instrumentsService: MockedInstance<InstrumentsService>;
  let loggingService: MockedInstance<LoggingService>;

  /** Compiles a fresh service against `config`, since the participant link base is fixed at construction. */
  const compile = async (config: { get: (key: string) => unknown; getOrThrow: (key: string) => unknown }) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        AssignmentsService,
        MockFactory.createForModelToken(getModelToken('Assignment')),
        MockFactory.createForModelToken(getModelToken('Group')),
        MockFactory.createForModelToken(getModelToken('Subject')),
        { provide: AuditLogger, useValue: { log: vi.fn() } },
        { provide: ConfigService, useValue: config },
        {
          provide: GatewayService,
          useValue: {
            createRemoteAssignment: vi.fn(),
            createRemoteAssignments: vi.fn(),
            deleteRemoteAssignment: vi.fn()
          }
        },
        { provide: InstrumentsService, useValue: { findUnassignableIds: vi.fn() } },
        { provide: LoggingService, useValue: { error: vi.fn() } }
      ]
    }).compile();

    assignmentModel = moduleRef.get(getModelToken('Assignment'));
    groupModel = moduleRef.get(getModelToken('Group'));
    subjectModel = moduleRef.get(getModelToken('Subject'));
    auditLogger = moduleRef.get(AuditLogger);
    gatewayService = moduleRef.get(GatewayService);
    instrumentsService = moduleRef.get(InstrumentsService);
    loggingService = moduleRef.get(LoggingService);
    assignmentsService = moduleRef.get(AssignmentsService);

    groupModel.findFirst.mockResolvedValue({ accessibleInstrumentIds: ['instrument-1', 'instrument-2'], id: GROUP_ID });
    subjectModel.findMany.mockResolvedValue([{ id: 'subject-1' }, { id: 'subject-2' }]);
    assignmentModel.findMany.mockResolvedValue([]);
    instrumentsService.findUnassignableIds.mockResolvedValue([]);
    assignmentModel.create.mockImplementation(({ data }: any) => {
      return Promise.resolve({ ...data, instrumentId: 'instrument-1' });
    });
    assignmentModel.deleteMany.mockResolvedValue({ count: 0 });
  };

  beforeEach(async () => {
    await compile({ get: () => 3500, getOrThrow: () => ({ origin: 'https://x' }) });
  });

  describe('bulkPreflight', () => {
    it('should report one assignment per subject per timepoint, since every timepoint applies to every subject', async () => {
      const result = await assignmentsService.bulkPreflight(
        request({
          subjectIds: ['subject-1', 'subject-2'],
          timepoints: [
            { expiresAt: futureDate(), instrumentId: 'instrument-1' },
            { expiresAt: futureDate(), instrumentId: 'instrument-2' }
          ]
        }),
        permissiveUser()
      );
      expect(result).toEqual({ assignmentCount: 4, subjectCount: 2, timepointCount: 2 });
    });

    it('should scope the group query by the caller ability, so an unreadable group is not found', async () => {
      groupModel.findFirst.mockResolvedValueOnce(null);
      await expect(assignmentsService.bulkPreflight(request(), permissiveUser())).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('should refuse a caller who cannot create assignments for the resolved group', async () => {
      await expect(assignmentsService.bulkPreflight(request(), readOnlyUser())).rejects.toBeInstanceOf(
        ForbiddenException
      );
    });

    it('should refuse an instrument the group has not opted into, since existing is not the same as assignable', async () => {
      const failure = await failureOf(
        assignmentsService.bulkPreflight(
          request({ timepoints: [{ expiresAt: futureDate(), instrumentId: 'instrument-other' }] }),
          permissiveUser()
        )
      );
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-other'], kind: 'INSTRUMENT_UNAVAILABLE' });
    });

    // An archived series stays on the group's opt-in list so unarchiving restores it, so that list
    // alone would still admit it.
    it('should refuse an archived series the group has opted into, since archiving retires it from new assignments', async () => {
      instrumentsService.findUnassignableIds.mockResolvedValueOnce(['instrument-1']);
      const failure = await failureOf(assignmentsService.bulkPreflight(request(), permissiveUser()));
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-1'], kind: 'INSTRUMENT_UNAVAILABLE' });
    });

    it('should refuse an instrument the group has not opted into without evaluating it, so a broken bundle cannot turn the refusal into a 500', async () => {
      instrumentsService.findUnassignableIds.mockImplementation((ids: string[]) => {
        return ids.includes('instrument-other')
          ? Promise.reject(new InternalServerErrorException('Failed to evaluate instrument'))
          : Promise.resolve([]);
      });
      const failure = await failureOf(
        assignmentsService.bulkPreflight(
          request({
            timepoints: [
              { expiresAt: futureDate(), instrumentId: 'instrument-1' },
              { expiresAt: futureDate(), instrumentId: 'instrument-other' }
            ]
          }),
          permissiveUser()
        )
      );
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-other'], kind: 'INSTRUMENT_UNAVAILABLE' });
    });

    it('should restrict subjects to the selected group and the caller ability', async () => {
      await assignmentsService.bulkPreflight(request(), permissiveUser());
      expect(subjectModel.findMany.mock.lastCall?.[0]).toMatchObject({
        where: { groupIds: { has: GROUP_ID }, id: { in: ['subject-1', 'subject-2'] } }
      });
    });

    it('should report a subject outside the group as unavailable without revealing whether it exists', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'subject-1' }]);
      const failure = await failureOf(assignmentsService.bulkPreflight(request(), permissiveUser()));
      expect(failure.issues).toContainEqual({ kind: 'SUBJECT_UNAVAILABLE', subjectIds: ['subject-2'] });
    });

    it('should report an outstanding unexpired assignment as a conflict', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([outstandingAssignment(futureDate())]);
      const failure = await failureOf(assignmentsService.bulkPreflight(request(), permissiveUser()));
      expect(failure.issues).toContainEqual({
        conflicts: [{ instrumentId: 'instrument-1', subjectId: 'subject-1' }],
        kind: 'CONFLICT'
      });
    });

    it('should not report one whose link has expired, though the gateway has yet to say so', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([outstandingAssignment(new Date(0))]);
      await expect(assignmentsService.bulkPreflight(request(), permissiveUser())).resolves.toBeDefined();
    });

    it('should scope the conflict query to this group, instrument, subjects, and live assignments only', async () => {
      await assignmentsService.bulkPreflight(request(), permissiveUser());
      expect(assignmentModel.findMany.mock.lastCall?.[0]).toMatchObject({
        where: {
          groupId: GROUP_ID,
          instrumentId: { in: ['instrument-1'] },
          status: 'OUTSTANDING',
          subjectId: { in: ['subject-1', 'subject-2'] }
        }
      });
    });

    it('should not look for conflicts when the caller has already accepted duplicates', async () => {
      await assignmentsService.bulkPreflight(request({ allowDuplicates: true }), permissiveUser());
      expect(assignmentModel.findMany).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    const data = () => ({
      expiresAt: futureDate(),
      groupId: GROUP_ID,
      instrumentId: 'instrument-1',
      subjectId: 'subject-1'
    });

    it('should connect no group to an ungrouped assignment, since connecting a null id would throw', async () => {
      await assignmentsService.create({ ...data(), groupId: null }, permissiveUser());
      expect(assignmentModel.create.mock.lastCall?.[0].data.group).toBeUndefined();
    });

    it('should refuse a group the caller cannot read, as though it did not exist', async () => {
      groupModel.findFirst.mockResolvedValueOnce(null);
      await expect(assignmentsService.create(data(), permissiveUser())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should refuse a group manager an assignment filed under a group they do not manage', async () => {
      await expect(assignmentsService.create(data(), userAt('GROUP_MANAGER', 'group-2'))).rejects.toBeInstanceOf(
        ForbiddenException
      );
    });

    it('should refuse an instrument the group has not opted into', async () => {
      const failure = await failureOf(
        assignmentsService.create({ ...data(), instrumentId: 'instrument-other' }, userAt('GROUP_MANAGER'))
      );
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-other'], kind: 'INSTRUMENT_UNAVAILABLE' });
    });

    it('should refuse to assign a file instrument, since the gateway has no way to upload its files', async () => {
      instrumentsService.findUnassignableIds.mockResolvedValueOnce(['instrument-1']);
      const failure = await failureOf(assignmentsService.create(data(), userAt('GROUP_MANAGER')));
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-1'], kind: 'INSTRUMENT_UNAVAILABLE' });
      expect(gatewayService.createRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should refuse an administrator an ungrouped assignment of a file instrument, which skips the group checks', async () => {
      instrumentsService.findUnassignableIds.mockResolvedValueOnce(['instrument-1']);
      const failure = await failureOf(assignmentsService.create({ ...data(), groupId: undefined }, userAt('ADMIN')));
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-1'], kind: 'INSTRUMENT_UNAVAILABLE' });
      expect(instrumentsService.findUnassignableIds).toHaveBeenCalledExactlyOnceWith(['instrument-1']);
      expect(gatewayService.createRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should refuse a subject outside the group, so its participant link cannot be issued elsewhere', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      const failure = await failureOf(assignmentsService.create(data(), userAt('GROUP_MANAGER')));
      expect(failure.issues).toContainEqual({ kind: 'SUBJECT_UNAVAILABLE', subjectIds: ['subject-1'] });
    });

    it('should write nothing to the model or the gateway when the request is refused', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await expect(assignmentsService.create(data(), userAt('GROUP_MANAGER'))).rejects.toThrow(
        UnprocessableEntityException
      );
      expect(assignmentModel.create).not.toHaveBeenCalled();
      expect(gatewayService.createRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should not look for conflicts, since a single assignment may duplicate an outstanding one', async () => {
      await assignmentsService.create(data(), userAt('GROUP_MANAGER'));
      expect(assignmentModel.findMany).not.toHaveBeenCalled();
    });

    it.each([null, undefined])(
      'should refuse a group manager an assignment with groupId %s, since every rule they hold names a group',
      async (groupId) => {
        await expect(assignmentsService.create({ ...data(), groupId }, userAt('GROUP_MANAGER'))).rejects.toBeInstanceOf(
          ForbiddenException
        );
        expect(assignmentModel.create).not.toHaveBeenCalled();
      }
    );

    it('should allow an administrator an ungrouped assignment, which the web client sends when no group is selected', async () => {
      await assignmentsService.create({ ...data(), groupId: undefined }, userAt('ADMIN'));
      expect(gatewayService.createRemoteAssignment).toHaveBeenCalledTimes(1);
    });

    it('should refuse an administrator an ungrouped assignment of an archived series, which skips the group checks', async () => {
      instrumentsService.findUnassignableIds.mockResolvedValueOnce(['instrument-1']);
      const failure = await failureOf(assignmentsService.create({ ...data(), groupId: undefined }, userAt('ADMIN')));
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-1'], kind: 'INSTRUMENT_UNAVAILABLE' });
      expect(assignmentModel.create).not.toHaveBeenCalled();
    });

    it('should file a grouped assignment under the group it names, so that group can find and cancel it', async () => {
      await assignmentsService.create(data(), userAt('GROUP_MANAGER'));
      expect(assignmentModel.create.mock.lastCall?.[0].data.group).toStrictEqual({ connect: { id: GROUP_ID } });
    });

    it('should store the redirect URL, so the gateway can send the subject there once they finish', async () => {
      await assignmentsService.create({ ...data(), redirectUrl: 'https://example.com/done' }, permissiveUser());
      expect(assignmentModel.create.mock.lastCall?.[0].data.redirectUrl).toBe('https://example.com/done');
    });

    it('should store the time zone the expiry was picked in and send it to the gateway with the assignment', async () => {
      await assignmentsService.create({ ...data(), expiryTimeZone: 'America/Toronto' }, permissiveUser());
      expect(assignmentModel.create.mock.lastCall?.[0].data.expiryTimeZone).toBe('America/Toronto');
      expect(gatewayService.createRemoteAssignment.mock.lastCall?.[0]).toMatchObject({
        expiryTimeZone: 'America/Toronto'
      });
    });

    it('should store the instant as sent and no time zone when a client gives none', async () => {
      const expiresAt = new Date(Date.now() + 86_400_000);
      await assignmentsService.create({ ...data(), expiresAt }, permissiveUser());
      const stored = assignmentModel.create.mock.lastCall?.[0].data;
      expect(stored?.expiresAt).toBe(expiresAt);
      expect(stored?.expiryTimeZone).toBeUndefined();
    });

    it('should store no redirect URL when none is given, leaving the subject on the completion screen', async () => {
      await assignmentsService.create(data(), permissiveUser());
      expect(assignmentModel.create.mock.lastCall?.[0].data.redirectUrl).toBeUndefined();
    });

    it('should allow a grouped assignment to a user granted only assignment creation in that group, which is less than managing it', async () => {
      const grantee = userAt('STANDARD', GROUP_ID, [{ action: 'create', groupId: GROUP_ID, subject: 'Assignment' }]);
      await assignmentsService.create(data(), grantee);
      expect(gatewayService.createRemoteAssignment).toHaveBeenCalledTimes(1);
    });

    it('should delete the staged row when the gateway refuses it, so no assignment exists without a working link', async () => {
      const failure = new Error('gateway down');
      gatewayService.createRemoteAssignment.mockRejectedValueOnce(failure);
      await expect(assignmentsService.create(data(), permissiveUser())).rejects.toBe(failure);
      const stagedId = assignmentModel.create.mock.lastCall?.[0].data.id;
      expect(assignmentModel.delete).toHaveBeenCalledExactlyOnceWith({ where: { id: stagedId } });
    });

    it('should not record an audit entry when the gateway refuses the assignment, since nothing was created', async () => {
      gatewayService.createRemoteAssignment.mockRejectedValueOnce(new Error('gateway down'));
      await expect(assignmentsService.create(data(), permissiveUser())).rejects.toThrow('gateway down');
      expect(auditLogger.log).not.toHaveBeenCalled();
    });

    it('should record a grouped assignment in the audit log under its group', async () => {
      await assignmentsService.create(data(), permissiveUser());
      expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('CREATE', 'ASSIGNMENT', {
        groupId: GROUP_ID,
        userId: 'user-1'
      });
    });

    it('should record an ungrouped assignment in the audit log with no group, since there is none to connect', async () => {
      await assignmentsService.create({ ...data(), groupId: undefined }, userAt('ADMIN'));
      expect(auditLogger.log.mock.lastCall?.[2]).toMatchObject({ groupId: null });
    });

    it('should point the participant link at the local gateway dev server outside production', async () => {
      await assignmentsService.create(data(), permissiveUser());
      const { id, url } = assignmentModel.create.mock.lastCall?.[0].data ?? {};
      expect(url).toBe(`http://localhost:3500/assignments/${id}`);
    });

    it('should open the participant link in the language chosen for the assignment', async () => {
      await assignmentsService.create({ ...data(), language: 'fr' }, permissiveUser());
      const { id, url } = assignmentModel.create.mock.lastCall?.[0].data ?? {};
      expect(url).toBe(`http://localhost:3500/assignments/${id}?lang=fr`);
    });

    it('should point the participant link at the gateway site address in production', async () => {
      await compile({
        get: (key) => (key === 'NODE_ENV' ? 'production' : undefined),
        getOrThrow: () => new URL('https://gateway.example.org/ignored/path')
      });
      await assignmentsService.create(data(), permissiveUser());
      const { id, url } = assignmentModel.create.mock.lastCall?.[0].data ?? {};
      expect(url).toBe(`https://gateway.example.org/assignments/${id}`);
    });
  });

  describe('createBulk', () => {
    it('should create one assignment per subject per timepoint', async () => {
      const assignments = await assignmentsService.createBulk(
        request({
          timepoints: [
            { expiresAt: futureDate(), instrumentId: 'instrument-1' },
            { expiresAt: futureDate(), instrumentId: 'instrument-2' }
          ]
        }),
        permissiveUser()
      );
      expect(assignments).toHaveLength(4);
      expect(assignmentModel.create).toHaveBeenCalledTimes(4);
    });

    it('should store the redirect URL on every assignment the batch creates', async () => {
      await assignmentsService.createBulk(request({ redirectUrl: 'https://example.com/done' }), permissiveUser());
      expect(assignmentModel.create.mock.calls.map(([args]) => args.data.redirectUrl)).toEqual([
        'https://example.com/done',
        'https://example.com/done'
      ]);
    });

    it('should store the time zone of each timepoint on the assignments created for it', async () => {
      await assignmentsService.createBulk(
        request({
          subjectIds: ['subject-1'],
          timepoints: [
            { expiresAt: futureDate(), expiryTimeZone: 'Asia/Tokyo', instrumentId: 'instrument-1' },
            { expiresAt: futureDate(), instrumentId: 'instrument-2' }
          ]
        }),
        permissiveUser()
      );
      // Assignments are staged concurrently, so the order in which they are created varies.
      expect(
        Object.fromEntries(
          assignmentModel.create.mock.calls.map(([{ data }]) => [data.instrument.connect.id, data.expiryTimeZone])
        )
      ).toStrictEqual({ 'instrument-1': 'Asia/Tokyo', 'instrument-2': undefined });
    });

    it('should send the whole batch to the gateway in a single call, so one bundle is fetched per instrument', async () => {
      await assignmentsService.createBulk(request(), permissiveUser());
      expect(gatewayService.createRemoteAssignments).toHaveBeenCalledTimes(1);
      expect(gatewayService.createRemoteAssignments.mock.lastCall?.[0]).toHaveLength(2);
    });

    it('should re-run the conflict check at create time, closing the race between review and submit', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([outstandingAssignment(futureDate())]);
      await expect(assignmentsService.createBulk(request(), permissiveUser())).rejects.toBeInstanceOf(
        UnprocessableEntityException
      );
      expect(assignmentModel.create).not.toHaveBeenCalled();
      expect(gatewayService.createRemoteAssignments).not.toHaveBeenCalled();
    });

    it('should refuse to assign a file instrument, since the gateway has no way to upload its files', async () => {
      instrumentsService.findUnassignableIds.mockResolvedValueOnce(['instrument-2']);
      const failure = await failureOf(
        assignmentsService.createBulk(
          request({
            timepoints: [
              { expiresAt: futureDate(), instrumentId: 'instrument-1' },
              { expiresAt: futureDate(), instrumentId: 'instrument-2' }
            ]
          }),
          permissiveUser()
        )
      );
      expect(failure.issues).toContainEqual({ instrumentIds: ['instrument-2'], kind: 'INSTRUMENT_UNAVAILABLE' });
      expect(assignmentModel.create).not.toHaveBeenCalled();
      expect(gatewayService.createRemoteAssignments).not.toHaveBeenCalled();
    });

    it('should create despite a conflict when the caller explicitly allowed duplicates', async () => {
      const assignments = await assignmentsService.createBulk(request({ allowDuplicates: true }), permissiveUser());
      expect(assignments).toHaveLength(2);
    });

    it('should delete every staged row when the gateway rejects the batch, leaving nothing behind', async () => {
      gatewayService.createRemoteAssignments.mockRejectedValueOnce(new Error('gateway down'));
      await expect(assignmentsService.createBulk(request(), permissiveUser())).rejects.toThrow('gateway down');
      expect(assignmentModel.deleteMany).toHaveBeenCalledTimes(1);
      expect(assignmentModel.deleteMany.mock.lastCall?.[0]).toMatchObject({ where: { id: { in: expect.any(Array) } } });
      expect(assignmentModel.deleteMany.mock.lastCall?.[0].where.id.in).toHaveLength(2);
    });

    it('should not record an audit entry when the batch failed, since nothing was created', async () => {
      gatewayService.createRemoteAssignments.mockRejectedValueOnce(new Error('gateway down'));
      await expect(assignmentsService.createBulk(request(), permissiveUser())).rejects.toThrow('gateway down');
      expect(auditLogger.log).not.toHaveBeenCalled();
    });

    it('should record one audit entry carrying the bulk counts, using the existing CREATE action', async () => {
      await assignmentsService.createBulk(request(), permissiveUser());
      expect(auditLogger.log).toHaveBeenCalledTimes(1);
      expect(auditLogger.log.mock.lastCall).toMatchObject([
        'CREATE',
        'ASSIGNMENT',
        { groupId: GROUP_ID, metadata: { createdCount: '2', mode: 'BULK', requestedCount: '2' } }
      ]);
    });

    it('should not attempt a rollback when staging fails before any row was staged', async () => {
      const failure = new Error('key generation failed');
      assignmentModel.create.mockRejectedValueOnce(failure);
      await expect(
        assignmentsService.createBulk(request({ subjectIds: ['subject-1'] }), permissiveUser())
      ).rejects.toBe(failure);
      expect(assignmentModel.deleteMany).not.toHaveBeenCalled();
    });

    it('should report the original failure when the rollback also fails, so the cleanup does not mask the cause', async () => {
      const failure = new Error('gateway down');
      gatewayService.createRemoteAssignments.mockRejectedValueOnce(failure);
      assignmentModel.deleteMany.mockRejectedValueOnce(new Error('database down'));
      await expect(assignmentsService.createBulk(request(), permissiveUser())).rejects.toBe(failure);
    });

    it('should log a failed rollback, so the orphaned rows can be found and removed', async () => {
      gatewayService.createRemoteAssignments.mockRejectedValueOnce(new Error('gateway down'));
      const rollbackFailure = new Error('database down');
      assignmentModel.deleteMany.mockRejectedValueOnce(rollbackFailure);
      await expect(assignmentsService.createBulk(request(), permissiveUser())).rejects.toThrow('gateway down');
      expect(loggingService.error).toHaveBeenCalledExactlyOnceWith(
        new Error('Failed to roll back staged bulk assignments', { cause: rollbackFailure })
      );
    });
  });

  describe('deleteBulk', () => {
    it('should delete outstanding assignments from the gateway and then from the database', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([
        { id: 'a-1', status: 'OUTSTANDING' },
        { id: 'a-2', status: 'OUTSTANDING' }
      ]);
      assignmentModel.delete.mockResolvedValue({});
      const result = await assignmentsService.deleteBulk(['a-1', 'a-2'], permissiveUser());
      expect(result).toEqual({ deletedCount: 2, failedIds: [] });
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledTimes(2);
      expect(assignmentModel.delete).toHaveBeenCalledTimes(2);
    });

    it('should skip the gateway call for expired assignments, since their links are already dead', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([{ id: 'a-1', status: 'EXPIRED' }]);
      assignmentModel.delete.mockResolvedValue({});
      const result = await assignmentsService.deleteBulk(['a-1'], permissiveUser());
      expect(result).toEqual({ deletedCount: 1, failedIds: [] });
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
      expect(assignmentModel.delete).toHaveBeenCalledTimes(1);
    });

    it('should delete an assignment only with the status it was read with, so one imported meanwhile keeps its records linked', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([
        { id: 'a-1', status: 'OUTSTANDING' },
        { id: 'a-2', status: 'EXPIRED' }
      ]);
      assignmentModel.delete.mockRejectedValueOnce(NO_MATCH_ERROR).mockResolvedValueOnce({});
      const result = await assignmentsService.deleteBulk(['a-1', 'a-2'], permissiveUser());
      expect(assignmentModel.delete.mock.calls).toEqual([
        [{ where: { id: 'a-1', status: 'OUTSTANDING' } }],
        [{ where: { id: 'a-2', status: 'EXPIRED' } }]
      ]);
      expect(result).toEqual({ deletedCount: 1, failedIds: ['a-1'] });
    });

    it('should report a failed assignment without stopping the rest of the batch', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([
        { id: 'a-1', status: 'OUTSTANDING' },
        { id: 'a-2', status: 'OUTSTANDING' }
      ]);
      gatewayService.deleteRemoteAssignment.mockRejectedValueOnce(new Error('gateway down'));
      assignmentModel.delete.mockResolvedValue({});
      const result = await assignmentsService.deleteBulk(['a-1', 'a-2'], permissiveUser());
      expect(result.deletedCount).toBe(1);
      expect(result.failedIds).toEqual(['a-1']);
    });

    it('should only find assignments that are outstanding, or that expired with nothing submitted, so no record loses its link', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([]);
      await assignmentsService.deleteBulk(['a-1'], permissiveUser());
      expect(assignmentModel.findMany.mock.lastCall?.[0]).toMatchObject({
        where: {
          id: { in: ['a-1'] },
          OR: [
            { status: 'OUTSTANDING' },
            { OR: [{ recordsDate: null }, { recordsDate: { isSet: false } }], status: 'EXPIRED' }
          ]
        }
      });
    });

    it('should log each assignment that failed to delete, so the failure can be investigated', async () => {
      const failure = new Error('gateway down');
      assignmentModel.findMany.mockResolvedValueOnce([{ id: 'a-1', status: 'OUTSTANDING' }]);
      gatewayService.deleteRemoteAssignment.mockRejectedValueOnce(failure);
      await assignmentsService.deleteBulk(['a-1'], permissiveUser());
      expect(loggingService.error).toHaveBeenCalledExactlyOnceWith(
        new Error('Failed to delete assignment a-1', { cause: failure })
      );
    });

    it('should scope the assignments it deletes to the caller ability', async () => {
      const user = userAt('GROUP_MANAGER');
      assignmentModel.findMany.mockResolvedValueOnce([]);
      await assignmentsService.deleteBulk(['a-1'], user);
      expect(assignmentModel.findMany.mock.lastCall?.[0]?.where?.AND).toStrictEqual([
        accessibleQuery(user.ability, 'delete', 'Assignment')
      ]);
    });

    it('should record each deleted assignment in its own group, so the group filter finds it', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([
        { groupId: GROUP_ID, id: 'a-1', status: 'EXPIRED' },
        { groupId: null, id: 'a-2', status: 'EXPIRED' }
      ]);
      assignmentModel.delete.mockResolvedValue({});
      await assignmentsService.deleteBulk(['a-1', 'a-2'], permissiveUser());
      expect(auditLogger.log.mock.calls).toEqual([
        ['DELETE', 'ASSIGNMENT', { groupId: GROUP_ID, metadata: { assignmentId: 'a-1' }, userId: 'user-1' }],
        ['DELETE', 'ASSIGNMENT', { groupId: null, metadata: { assignmentId: 'a-2' }, userId: 'user-1' }]
      ]);
    });

    it('should record no deletion for an assignment that failed to delete', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([{ groupId: GROUP_ID, id: 'a-1', status: 'OUTSTANDING' }]);
      gatewayService.deleteRemoteAssignment.mockRejectedValueOnce(new Error('gateway down'));
      await assignmentsService.deleteBulk(['a-1'], permissiveUser());
      expect(auditLogger.log).not.toHaveBeenCalled();
    });
  });

  describe('find', () => {
    it('should filter by the requested group and subject', async () => {
      await assignmentsService.find(
        { groupId: GROUP_ID, subjectId: 'subject-1' },
        { ability: permissiveUser().ability }
      );
      expect(assignmentModel.findMany.mock.lastCall?.[0]?.where?.AND).toContainEqual({
        groupId: GROUP_ID,
        subjectId: 'subject-1'
      });
    });

    it('should scope the query to what the caller may read, so other groups stay hidden', async () => {
      await assignmentsService.find({}, { ability: userAt('GROUP_MANAGER').ability });
      expect(assignmentModel.findMany.mock.lastCall?.[0]?.where?.AND?.[0]).toEqual({
        OR: [{ groupId: { in: [GROUP_ID] } }]
      });
    });

    it('should apply neither filter nor restriction for an internal caller that passes nothing', async () => {
      await assignmentsService.find();
      expect(assignmentModel.findMany.mock.lastCall?.[0]?.where?.AND).toStrictEqual([
        {},
        { groupId: undefined, subjectId: undefined }
      ]);
    });

    it('should return the assignments the model finds', async () => {
      const assignments = [{ id: 'a-1' }, { id: 'a-2' }];
      assignmentModel.findMany.mockResolvedValueOnce(assignments);
      await expect(assignmentsService.find()).resolves.toBe(assignments);
    });
  });

  describe('findById', () => {
    it('should return the assignment with that id', async () => {
      const assignment = { id: 'assignment-1' };
      assignmentModel.findFirst.mockResolvedValueOnce(assignment);
      await expect(assignmentsService.findById('assignment-1', { ability: permissiveUser().ability })).resolves.toBe(
        assignment
      );
    });

    it('should refuse an assignment the caller cannot read as though it did not exist', async () => {
      assignmentModel.findFirst.mockResolvedValueOnce(null);
      await expect(assignmentsService.findById('assignment-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should scope the lookup to what the caller may read', async () => {
      assignmentModel.findFirst.mockResolvedValueOnce({ id: 'assignment-1' });
      await assignmentsService.findById('assignment-1', { ability: userAt('GROUP_MANAGER').ability });
      expect(assignmentModel.findFirst.mock.lastCall?.[0]).toEqual({
        where: { AND: [{ OR: [{ groupId: { in: [GROUP_ID] } }] }], id: 'assignment-1' }
      });
    });
  });

  describe('findOutstandingIds', () => {
    it('should return the given ids that name an outstanding assignment, selecting nothing else', async () => {
      assignmentModel.findMany.mockResolvedValueOnce([{ id: 'assignment-2' }]);
      await expect(assignmentsService.findOutstandingIds(['assignment-1', 'assignment-2'])).resolves.toStrictEqual([
        'assignment-2'
      ]);
      expect(assignmentModel.findMany).toHaveBeenCalledExactlyOnceWith({
        select: { id: true },
        where: { id: { in: ['assignment-1', 'assignment-2'] }, status: 'OUTSTANDING' }
      });
    });
  });

  describe('findPrivateKeyById', () => {
    it('should select only the private key of the assignment with that id', async () => {
      const privateKey = new Uint8Array([1, 2, 3]);
      assignmentModel.findUniqueOrThrow.mockResolvedValueOnce({ encryptionKeyPair: { privateKey } });
      await expect(assignmentsService.findPrivateKeyById('assignment-1')).resolves.toBe(privateKey);
      expect(assignmentModel.findUniqueOrThrow).toHaveBeenCalledExactlyOnceWith({
        select: { encryptionKeyPair: { select: { privateKey: true } } },
        where: { id: 'assignment-1' }
      });
    });
  });

  describe('updateById', () => {
    beforeEach(() => {
      assignmentModel.findFirst.mockResolvedValue({ status: 'OUTSTANDING' });
    });

    it('should refuse an assignment the caller cannot update before deleting it on the gateway, which cannot be undone', async () => {
      assignmentModel.findFirst.mockResolvedValueOnce(null);
      await expect(
        assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser())
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
    });

    it.each(['CANCELED', 'COMPLETE', 'EXPIRED'])(
      'should refuse to cancel one that is %s without calling the gateway, since a page loaded earlier still offers to',
      async (status) => {
        assignmentModel.findFirst.mockResolvedValueOnce({ status });
        await expect(
          assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser())
        ).rejects.toBeInstanceOf(ConflictException);
        expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
        expect(assignmentModel.update).not.toHaveBeenCalled();
      }
    );

    it('should refuse to cancel one whose answers were imported while the gateway deleted its copy, and record no update', async () => {
      assignmentModel.update.mockRejectedValueOnce(NO_MATCH_ERROR);
      await expect(
        assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser())
      ).rejects.toBeInstanceOf(ConflictException);
      expect(assignmentModel.update).toHaveBeenCalledExactlyOnceWith({
        data: { status: 'CANCELED' },
        where: { AND: [{}], id: 'assignment-1', status: 'OUTSTANDING' }
      });
      expect(auditLogger.log).not.toHaveBeenCalled();
    });

    it('should surface any other failure to cancel as it is, so a lost connection is not reported as a conflict', async () => {
      const failure = new Error('Unreachable');
      assignmentModel.update.mockRejectedValueOnce(failure);
      await expect(
        assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser())
      ).rejects.toBe(failure);
    });

    it("should scope the lookup to the caller's groups, so a manager outside the group cannot kill its link", async () => {
      assignmentModel.findFirst.mockResolvedValueOnce(null);
      await expect(
        assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, userAt('GROUP_MANAGER'))
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(assignmentModel.findFirst.mock.lastCall?.[0]).toMatchObject({
        where: { AND: [{ OR: [{ groupId: { in: [GROUP_ID] } }] }], id: 'assignment-1' }
      });
    });

    it('should delete the gateway copy of an assignment the caller cancels, so its link stops working', async () => {
      assignmentModel.update.mockResolvedValueOnce({ groupId: GROUP_ID, id: 'assignment-1' });
      await assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser());
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledExactlyOnceWith('assignment-1');
    });

    it('should leave the gateway copy alone for a status other than canceled, since its link must keep working', async () => {
      assignmentModel.update.mockResolvedValueOnce({ groupId: GROUP_ID, id: 'assignment-1' });
      await assignmentsService.updateById('assignment-1', { status: 'EXPIRED' }, permissiveUser());
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should record the update in the audit log under the assignment group', async () => {
      assignmentModel.update.mockResolvedValueOnce({ groupId: GROUP_ID, id: 'assignment-1' });
      await assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser());
      expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('UPDATE', 'ASSIGNMENT', {
        groupId: GROUP_ID,
        userId: 'user-1'
      });
    });

    it('should return the updated assignment', async () => {
      const updated = { groupId: GROUP_ID, id: 'assignment-1', status: 'CANCELED' };
      assignmentModel.update.mockResolvedValueOnce(updated);
      await expect(
        assignmentsService.updateById('assignment-1', { status: 'CANCELED' }, permissiveUser())
      ).resolves.toBe(updated);
    });
  });

  describe('updateStatusById', () => {
    const completedAt = new Date('2026-01-01T00:00:00.000Z');

    it('should set what the gateway reports only on an assignment still outstanding, so as not to undo a cancellation', async () => {
      await assignmentsService.updateStatusById('assignment-1', { completedAt, status: 'COMPLETE' });
      expect(assignmentModel.update).toHaveBeenCalledExactlyOnceWith({
        data: { completedAt, status: 'COMPLETE' },
        where: { id: 'assignment-1', status: 'OUTSTANDING' }
      });
    });

    it('should set it in the transaction it is given, so that it is not set without the records', async () => {
      const transaction = { assignment: { update: vi.fn() } };
      await assignmentsService.updateStatusById(
        'assignment-1',
        { completedAt, status: 'COMPLETE' },
        { transaction: transaction as any }
      );
      expect(transaction.assignment.update).toHaveBeenCalledOnce();
      expect(assignmentModel.update).not.toHaveBeenCalled();
    });
  });
});
