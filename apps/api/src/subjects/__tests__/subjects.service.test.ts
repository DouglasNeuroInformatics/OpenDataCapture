import { CryptoService, getModelToken, LoggingService, PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import { Prisma } from '@prisma/client';
import type { Subject } from '@prisma/client';
import { pick } from 'lodash-es';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AbilityFactory } from '@/auth/ability.factory';
import { accessibleQuery, createAppAbility } from '@/auth/ability.utils';
import type { RuntimePrismaClient } from '@/core/prisma';
import { StorageService } from '@/storage/storage.service';

import { SubjectNamesService } from '../subject-names.service';
import { SubjectsService } from '../subjects.service';

describe('SubjectsService', () => {
  const transaction = { subject: { createMany: vi.fn() } };

  let storageService: MockedInstance<StorageService>;
  let loggingService: MockedInstance<LoggingService>;
  let subjectNamesService: MockedInstance<SubjectNamesService>;
  let subjectsService: SubjectsService;
  let subjectModel: MockedInstance<Model<'Subject'>>;
  let prismaClient: MockedInstance<RuntimePrismaClient> & {
    [key: string]: any;
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        MockFactory.createForService(CryptoService),
        SubjectsService,
        MockFactory.createForService(StorageService),
        MockFactory.createForService(LoggingService),
        MockFactory.createForService(SubjectNamesService),
        MockFactory.createForModelToken(getModelToken('Subject')),
        {
          provide: PRISMA_CLIENT_TOKEN,
          useValue: {
            // Given a list of queries by the deletions, and a function by whatever saves a name.
            $transaction: vi.fn((queries: ((client: typeof transaction) => unknown) | unknown[]) => {
              return Promise.resolve(
                typeof queries === 'function'
                  ? queries(transaction)
                  : [{ count: 0 }, { count: 0 }, { count: 0 }, { count: 0 }, {}]
              );
            }),
            assignment: {
              deleteMany: vi.fn(),
              findMany: vi.fn().mockResolvedValue([])
            },
            group: {
              findMany: vi.fn()
            },
            instrumentRecord: {
              deleteMany: vi.fn(),
              findMany: vi.fn().mockResolvedValue([]),
              groupBy: vi.fn()
            },
            instrumentRecordFile: {
              deleteMany: vi.fn(),
              findMany: vi.fn().mockResolvedValue([])
            },
            session: {
              deleteMany: vi.fn()
            },
            subject: {
              delete: vi.fn()
            }
          }
        }
      ]
    }).compile();
    storageService = moduleRef.get(StorageService);
    loggingService = moduleRef.get(LoggingService);
    subjectModel = moduleRef.get(getModelToken('Subject'));
    subjectNamesService = moduleRef.get(SubjectNamesService);
    subjectNamesService.isSavingEnabled.mockResolvedValue(true);
    subjectNamesService.isSavingEnabledForWrite.mockResolvedValue(true);
    transaction.subject.createMany.mockReset();
    subjectsService = moduleRef.get(SubjectsService);
    prismaClient = moduleRef.get(PRISMA_CLIENT_TOKEN);
  });

  describe('addGroupForSubjects', () => {
    // The exclusion belongs in the query, not the caller: mongodb arrays admit duplicates, so a
    // caller filtering against a list it read earlier would push the id twice under concurrency.
    it('should skip subjects already in the group from within the query itself', async () => {
      await subjectsService.addGroupForSubjects(['subject-1', 'subject-2'], 'group-1');

      expect(subjectModel.updateMany.mock.lastCall?.[0]).toMatchObject({
        data: { groupIds: { push: 'group-1' } },
        where: {
          id: { in: ['subject-1', 'subject-2'] },
          NOT: { groupIds: { has: 'group-1' } }
        }
      });
    });

    it('should associate every subject in one write rather than one per subject', async () => {
      await subjectsService.addGroupForSubjects(['subject-1', 'subject-2', 'subject-3'], 'group-1');

      expect(subjectModel.updateMany).toHaveBeenCalledOnce();
      expect(subjectModel.update).not.toHaveBeenCalled();
    });
  });

  describe('assertCustomIdsUsable', () => {
    /** A member of group-1, which is named "Group One". */
    const member = {
      ability: createAppAbility([
        { action: 'read', conditions: { groupIds: { hasSome: ['group-1'] } }, subject: 'Subject' }
      ]),
      groups: [{ id: 'group-1' }]
    } as RequestUser;
    const userInNoGroup = {
      ability: createAppAbility([{ action: 'read', conditions: { groupIds: { hasSome: [] } }, subject: 'Subject' }]),
      groups: [] as RequestUser['groups']
    } as RequestUser;
    const administrator = {
      ability: createAppAbility([{ action: 'manage', subject: 'all' }]),
      groups: [] as RequestUser['groups']
    } as RequestUser;
    const group = { name: 'Group One' };

    it('should refuse a custom id whose subject the caller cannot read, without naming the id or its group', async () => {
      subjectModel.findMany.mockResolvedValueOnce([
        { groupIds: ['group-1'], id: 'Group_One$1' },
        { groupIds: ['group-2'], id: 'Two$1' }
      ]);
      await expect(
        subjectsService.assertCustomIdsUsable(['Group_One$1', 'Two$1'], { currentUser: member, group })
      ).rejects.toThrowError(new ConflictException('A custom ID in this request is not available'));
    });

    it('should accept the custom id of a subject in any group the caller can read', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ groupIds: ['group-2', 'group-1'], id: 'Two$1' }]);
      await expect(
        subjectsService.assertCustomIdsUsable(['Two$1'], { currentUser: member, group })
      ).resolves.toBeUndefined();
    });

    // `accessibleQuery` throws for such a caller, which would answer the request with a 500.
    it('should refuse as usual a caller who holds no rule to read subjects', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ groupIds: ['group-2'], id: 'Two$1' }]);
      await expect(
        subjectsService.assertCustomIdsUsable(['Two$1'], {
          currentUser: { ...member, ability: createAppAbility([]) },
          group
        })
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should look up only custom ids, since a derived id names the same person in every group', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.assertCustomIdsUsable(['Group_One$1', 'a'.repeat(64), `cf_${'a'.repeat(64)}`], {
        currentUser: member,
        group
      });
      expect(subjectModel.findMany).toHaveBeenCalledExactlyOnceWith({
        select: { groupIds: true, id: true },
        where: { id: { in: ['Group_One$1'] } }
      });
    });

    describe('the id of a subject in no group', () => {
      it('should be accepted for a session without a group from a user who belongs to none', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'root$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], { currentUser: userInNoGroup, group: null })
        ).resolves.toBeUndefined();
      });

      it('should be refused to a member of a group who leaves the group out, since the answer returns the subject', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'root$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], { currentUser: member, group: null })
        ).rejects.toBeInstanceOf(ConflictException);
      });

      it('should be refused for a session in a group, whose users could then read the subject', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'root$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], { currentUser: member, group })
        ).rejects.toBeInstanceOf(ConflictException);
      });

      // A request that fails after creating the subject leaves it in no group, and must work when sent again.
      it('should be accepted when it is scoped to the group of the session', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'Group_One$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['Group_One$1'], { currentUser: member, group })
        ).resolves.toBeUndefined();
      });

      // A group manager can rename their group, and would otherwise reach every subject in no group.
      it('should be refused to a group that is named as the default group is', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'root$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], {
            currentUser: member,
            group: { name: DEFAULT_GROUP_NAME }
          })
        ).rejects.toBeInstanceOf(ConflictException);
      });

      it('should be accepted from a caller who can read every subject, whatever the session', async () => {
        subjectModel.findMany.mockResolvedValueOnce([{ groupIds: [], id: 'root$1' }]);
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], { currentUser: administrator, group })
        ).resolves.toBeUndefined();
      });
    });

    describe('an id no subject has yet', () => {
      beforeEach(() => {
        subjectModel.findMany.mockResolvedValueOnce([]);
        prismaClient.group.findMany.mockResolvedValue([
          { name: 'Group One' },
          { name: 'Group_One' },
          { name: 'Group Two' },
          { name: DEFAULT_GROUP_NAME }
        ]);
      });

      // Whoever creates it, the other group's own users could then not use the id.
      it.each([
        { caller: 'a member', currentUser: member },
        { caller: 'an administrator', currentUser: administrator }
      ])(
        'should be refused to $caller when it is scoped to another group, exactly as one in use is',
        async ({ currentUser }) => {
          await expect(
            subjectsService.assertCustomIdsUsable(['Group_One$1', 'Group_Two$1'], { currentUser, group })
          ).rejects.toThrowError(new ConflictException('A custom ID in this request is not available'));
        }
      );

      it("should be accepted with the session's own scope, even when another group's name gives the same one", async () => {
        await expect(
          subjectsService.assertCustomIdsUsable(['Group_One$1'], { currentUser: member, group })
        ).resolves.toBeUndefined();
      });

      it('should be accepted with the default scope without a group, even when a group has that name', async () => {
        await expect(
          subjectsService.assertCustomIdsUsable(['root$1'], { currentUser: administrator, group: null })
        ).resolves.toBeUndefined();
      });

      it('should be accepted with no scope or one that matches no group, as a renamed group leaves behind', async () => {
        await expect(
          subjectsService.assertCustomIdsUsable(['1001', 'Old_Name$1'], { currentUser: member, group })
        ).resolves.toBeUndefined();
      });

      it('should read the groups once for a whole batch, and not at all when every id has the scope of the session', async () => {
        await subjectsService.assertCustomIdsUsable(['1001', '1002', 'Old_Name$1'], { currentUser: member, group });
        expect(prismaClient.group.findMany).toHaveBeenCalledExactlyOnceWith({ select: { name: true } });

        subjectModel.findMany.mockResolvedValueOnce([]);
        await subjectsService.assertCustomIdsUsable(['Group_One$1', 'Group_One$2'], { currentUser: member, group });
        expect(prismaClient.group.findMany).toHaveBeenCalledOnce();
      });
    });
  });

  describe('create', () => {
    it('should call the subject model', async () => {
      const subject = { dateOfBirth: new Date(2000), id: '123', sex: 'MALE' } as const;
      await subjectsService.create(subject);
      expect(subjectModel.create.mock.lastCall?.[0]).toMatchObject({ data: pick(subject, 'dateOfBirth', 'sex') });
    });

    it('should throw a ConflictException if a subject with the provided id already exists', async () => {
      subjectModel.exists.mockResolvedValueOnce(true);
      await expect(
        subjectsService.create({ dateOfBirth: new Date(2000), id: '123', sex: 'MALE' })
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('createMany', () => {
    // `demo.service.ts` hands `sessionsService.create` a whole row, which reaches this method.
    it('should keep the demographics of a new subject and drop the fields the caller may not set', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      const row: Subject = {
        createdAt: new Date(0),
        dateOfBirth: new Date(2000, 0, 1),
        firstName: 'Ada',
        groupIds: ['group-9'],
        id: 'subject-1',
        lastName: 'Lovelace',
        sex: 'FEMALE',
        updatedAt: new Date(0)
      };

      await subjectsService.createMany([row]);

      expect(transaction.subject.createMany.mock.lastCall?.[0].data).toStrictEqual([
        {
          dateOfBirth: row.dateOfBirth,
          firstName: 'Ada',
          groupIds: [],
          id: 'subject-1',
          lastName: 'Lovelace',
          sex: 'FEMALE'
        }
      ]);
    });
  });

  describe('createMany (the saving of names)', () => {
    const ada = { dateOfBirth: new Date(2000, 0, 1), firstName: 'Ada', id: 'subject-1', lastName: 'Lovelace' };
    const withoutName = { dateOfBirth: ada.dateOfBirth, groupIds: [], id: 'subject-1', sex: undefined };

    beforeEach(() => {
      subjectModel.findMany.mockResolvedValueOnce([]);
    });

    it('should drop the names a client sends while they are not saved, keeping the rest', async () => {
      subjectNamesService.isSavingEnabled.mockResolvedValueOnce(false);
      await subjectsService.createMany([ada]);
      expect(subjectModel.createMany.mock.lastCall?.[0].data).toStrictEqual([withoutName]);
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    });

    it('should neither read the setting nor open a transaction for a subject sent without a name', async () => {
      await subjectsService.createMany([{ id: 'subject-1' }]);
      expect(subjectNamesService.isSavingEnabled).not.toHaveBeenCalled();
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    });

    it('should save a name in the transaction that reads the setting for it, which turning it off conflicts with', async () => {
      await subjectsService.createMany([ada]);
      expect(subjectNamesService.isSavingEnabledForWrite).toHaveBeenCalledExactlyOnceWith(transaction);
      expect(transaction.subject.createMany.mock.lastCall?.[0].data).toMatchObject([ada]);
      expect(subjectModel.createMany).not.toHaveBeenCalled();
    });

    it('should save no name after a conflict with saving being turned off, by reading the setting again', async () => {
      subjectNamesService.isSavingEnabledForWrite
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Write conflict', { clientVersion: '6', code: 'P2034' })
        )
        .mockResolvedValueOnce(false);
      await subjectsService.createMany([ada]);
      expect(transaction.subject.createMany).toHaveBeenCalledOnce();
      expect(transaction.subject.createMany.mock.lastCall?.[0].data).toStrictEqual([withoutName]);
    });
  });

  describe('createMany (existing and repeated subjects)', () => {
    it('should create a subject named twice in one request only once, keeping its first entry', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);

      await subjectsService.createMany([
        { firstName: 'First', id: 'subject-1' },
        { firstName: 'Second', id: 'subject-1' }
      ]);

      const { data } = transaction.subject.createMany.mock.lastCall![0];
      expect(data).toMatchObject([{ firstName: 'First', id: 'subject-1' }]);
    });

    it('should create only the subjects that do not exist yet', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'subject-1' }]);

      await subjectsService.createMany([{ id: 'subject-1' }, { id: 'subject-2' }]);

      expect(subjectModel.createMany.mock.lastCall?.[0].data).toMatchObject([{ id: 'subject-2' }]);
    });

    it('should not issue a write when every subject already exists', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'subject-1' }]);

      await expect(subjectsService.createMany([{ id: 'subject-1' }])).resolves.toEqual([]);
      expect(subjectModel.createMany).not.toHaveBeenCalled();
    });
  });

  describe('count', () => {
    it('should count only the subjects the caller may read that match the filter', async () => {
      const ability = createAppAbility([
        { action: 'read', conditions: { groupIds: { has: 'group-1' } }, subject: 'Subject' }
      ]);
      subjectModel.count.mockResolvedValueOnce(4);

      await expect(subjectsService.count({ sex: 'FEMALE' }, { ability })).resolves.toBe(4);
      expect(subjectModel.count).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'read', 'Subject'), { sex: 'FEMALE' }] }
      });
    });

    it('should count every subject when given no filter', async () => {
      subjectModel.count.mockResolvedValueOnce(7);

      await expect(subjectsService.count()).resolves.toBe(7);
      expect(subjectModel.count).toHaveBeenCalledWith({ where: { AND: [{}, {}] } });
    });
  });

  describe('findGroupIds', () => {
    it('should look the id up in every group, so a subject the caller cannot read is still found', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ groupIds: ['group-2'] });
      await expect(subjectsService.findGroupIds('subject-1')).resolves.toStrictEqual(['group-2']);
      expect(subjectModel.findFirst).toHaveBeenCalledWith({ select: { groupIds: true }, where: { id: 'subject-1' } });
    });

    it('should return null when no subject has the id', async () => {
      subjectModel.findFirst.mockResolvedValueOnce(null);
      await expect(subjectsService.findGroupIds('subject-1')).resolves.toBeNull();
    });
  });

  describe('removeAddedGroup', () => {
    // A concurrent request may have changed the list since, and setting it back would undo that change.
    it('should set the groups back only while they are exactly what the push left', async () => {
      await subjectsService.removeAddedGroup('subject-1', { groupId: 'group-1', groupIdsBefore: ['group-2'] });
      expect(subjectModel.updateMany).toHaveBeenCalledWith({
        data: { groupIds: { set: ['group-2'] } },
        where: { groupIds: { equals: ['group-2', 'group-1'] }, id: 'subject-1' }
      });
    });
  });

  describe('find', () => {
    it('should return the array returned by the subject model', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: '123' }]);
      await expect(subjectsService.find()).resolves.toMatchObject([{ id: '123' }]);
    });
    it('should return the array of subjects with records', async () => {
      prismaClient.instrumentRecord.groupBy.mockResolvedValueOnce([{ subjectId: '123' }]);
      subjectModel.findMany.mockResolvedValueOnce([{ id: '123' }]);
      await expect(subjectsService.find({ hasRecord: true })).resolves.toMatchObject([{ id: '123' }]);
      expect(subjectModel.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: [{}, {}, { id: { in: ['123'] } }]
          })
        })
      );
    });
    // `distinct` is applied by the prisma query engine, so it returns one row per record over the
    // wire; grouping asks mongodb for one row per subject instead.
    it('should group the ids in the database rather than deduplicating them after the fact', async () => {
      prismaClient.instrumentRecord.groupBy.mockResolvedValueOnce([{ subjectId: '123' }]);
      subjectModel.findMany.mockResolvedValueOnce([{ id: '123' }]);
      await subjectsService.find({ hasRecord: true });
      expect(prismaClient.instrumentRecord.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ by: ['subjectId'] })
      );
    });
    it('should filter instrument records by groupId when provided', async () => {
      prismaClient.instrumentRecord.groupBy.mockResolvedValueOnce([{ subjectId: '123' }]);
      subjectModel.findMany.mockResolvedValueOnce([{ id: '123' }]);
      await subjectsService.find({ groupId: 'group-1', hasRecord: true });
      expect(prismaClient.instrumentRecord.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { AND: [{}, { groupId: 'group-1' }] }
        })
      );
    });
    it('should constrain the record query to what the caller may read, so the filter cannot be resolved from other groups records', async () => {
      prismaClient.instrumentRecord.groupBy.mockResolvedValueOnce([]);
      subjectModel.findMany.mockResolvedValueOnce([]);
      // Conditions are what make this meaningful: an unconditional read rule yields `{}`, which is
      // indistinguishable from the ability never having been applied.
      const ability = createAppAbility([
        { action: 'read', conditions: { groupId: { in: ['group-1'] } }, subject: 'InstrumentRecord' },
        { action: 'read', conditions: { groupIds: { hasSome: ['group-1'] } }, subject: 'Subject' }
      ]);
      await subjectsService.find({ hasRecord: true }, { ability });
      const [call] = prismaClient.instrumentRecord.groupBy.mock.lastCall as [{ where: { AND: unknown[] } }];
      expect(call.where.AND[0]).toStrictEqual(accessibleQuery(ability, 'read', 'InstrumentRecord'));
    });

    // A STANDARD user holds `create` but not `read` on InstrumentRecord, and this route's guard names
    // `read Subject`, so they reach the service. `accessibleQuery` throws on an ability with no rule
    // for the subject at all, which escapes as a 500 rather than the empty list they should see.
    it('should return an empty list for a caller who may read no records, rather than throwing', async () => {
      const abilityFactory = new AbilityFactory(MockFactory.createMock(LoggingService) as unknown as LoggingService);
      const ability = abilityFactory.createForPayload(
        {
          basePermissionLevel: 'STANDARD',
          firstName: null,
          groups: [],
          id: 'user-1',
          kind: 'login',
          lastName: null,
          mustResetPassword: false,
          username: 'standard-user'
        },
        []
      );
      subjectModel.findMany.mockResolvedValueOnce([]);

      await expect(subjectsService.find({ hasRecord: true }, { ability })).resolves.toStrictEqual([]);

      expect(prismaClient.instrumentRecord.groupBy).not.toHaveBeenCalled();
      const [call] = subjectModel.findMany.mock.lastCall as [{ where: { AND: unknown[] } }];
      expect(call.where.AND).toContainEqual({ id: { in: [] } });
    });
    it('should pass all subject IDs returned by instrument records to the subject query', async () => {
      prismaClient.instrumentRecord.groupBy.mockResolvedValueOnce([{ subjectId: '123' }, { subjectId: '456' }]);
      subjectModel.findMany.mockResolvedValueOnce([{ id: '123' }, { id: '456' }]);
      await subjectsService.find({ hasRecord: true });
      expect(subjectModel.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: [{}, {}, { id: { in: ['123', '456'] } }]
          })
        })
      );
    });
  });

  describe('deleteById', () => {
    /** May delete a subject in group-1 along with its records, assignments and sessions there. */
    const groupOneDeleter = () => {
      return createAppAbility([
        { action: 'delete', conditions: { groupIds: { has: 'group-1' } }, subject: 'Subject' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'InstrumentRecord' },
        { action: 'delete', conditions: { groupId: { in: ['group-1'] } }, subject: 'Assignment' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'Session' }
      ]);
    };

    it('should delete the subject via the subject model and not call $transaction, if force is falsy', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await subjectsService.deleteById('123');
      expect(subjectModel.delete).toHaveBeenCalledOnce();
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
    });
    it('should use $transaction if force is set to true', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await subjectsService.deleteById('123', { force: true });
      expect(subjectModel.delete).not.toHaveBeenCalled();
      expect(prismaClient.$transaction).toHaveBeenCalledOnce();
    });
    it('should pass operations to $transaction in order: files, instrumentRecord, assignment, session, subject', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      const fileOp = 'file-op';
      prismaClient.instrumentRecordFile.deleteMany.mockReturnValueOnce(fileOp);
      const instrumentRecordOp = 'instrumentRecord-op';
      const assignmentOp = 'assignment-op';
      const sessionOp = 'session-op';
      const subjectOp = 'subject-op';
      prismaClient.instrumentRecord.deleteMany.mockReturnValueOnce(instrumentRecordOp);
      prismaClient.assignment.deleteMany.mockReturnValueOnce(assignmentOp);
      prismaClient.session.deleteMany.mockReturnValueOnce(sessionOp);
      prismaClient.subject.delete.mockReturnValueOnce(subjectOp);
      await subjectsService.deleteById('123', { force: true });
      expect(prismaClient.$transaction).toHaveBeenCalledWith([
        fileOp,
        instrumentRecordOp,
        assignmentOp,
        sessionOp,
        subjectOp
      ]);
    });

    it("should delete the subject's assignments in the same transaction, so a subject who was sent a remote assignment can still be force-deleted", async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.assignment.findMany.mockResolvedValueOnce([
        { groupId: 'group-1', id: 'assignment-1' },
        { groupId: 'group-1', id: 'assignment-2' }
      ]);
      const assignmentOp = 'assignment-op';
      prismaClient.assignment.deleteMany.mockReturnValueOnce(assignmentOp);
      await expect(subjectsService.deleteById('123', { ability: groupOneDeleter(), force: true })).resolves.toEqual({
        deletedRecordCount: 0
      });
      expect(prismaClient.assignment.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['assignment-1', 'assignment-2'] } }
      });
      expect(prismaClient.$transaction.mock.lastCall?.[0]).toContain(assignmentOp);
    });

    // A scoped read would hide such an assignment until the subject delete failed on it.
    it('should read every assignment of the subject regardless of scope, so none the caller cannot delete goes unseen', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await subjectsService.deleteById('123', { ability: groupOneDeleter(), force: true });
      expect(prismaClient.assignment.findMany).toHaveBeenCalledExactlyOnceWith({
        select: { groupId: true, id: true },
        where: { subjectId: '123' }
      });
    });

    it('should refuse with a conflict and write nothing when any assignment is outside what the caller may delete', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.assignment.findMany.mockResolvedValueOnce([
        { groupId: 'group-1', id: 'assignment-1' },
        { groupId: 'group-2', id: 'assignment-2' }
      ]);
      await expect(subjectsService.deleteById('123', { ability: groupOneDeleter(), force: true })).rejects.toThrow(
        ConflictException
      );
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
      expect(prismaClient.assignment.deleteMany).not.toHaveBeenCalled();
      expect(prismaClient.instrumentRecord.deleteMany).not.toHaveBeenCalled();
      expect(prismaClient.session.deleteMany).not.toHaveBeenCalled();
      expect(prismaClient.subject.delete).not.toHaveBeenCalled();
      expect(storageService.deleteObjects).not.toHaveBeenCalled();
    });

    // Below ADMIN, this route is reached through an extra `delete Subject` grant, which carries no
    // Assignment rule; `accessibleQuery` would throw on such an ability rather than match nothing.
    it('should force-delete a subject who has no assignments for a caller holding no Assignment rule', async () => {
      const ability = createAppAbility([
        { action: 'delete', conditions: { groupIds: { has: 'group-1' } }, subject: 'Subject' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'InstrumentRecord' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'Session' }
      ]);
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await expect(subjectsService.deleteById('123', { ability, force: true })).resolves.toEqual({
        deletedRecordCount: 0
      });
      expect(prismaClient.assignment.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [] } } });
      expect(prismaClient.$transaction).toHaveBeenCalledOnce();
    });
    it('should scope the subject and its dependent records and sessions to delete permissions', async () => {
      const ability = createAppAbility([
        { action: 'delete', conditions: { groupIds: { has: 'group-1' } }, subject: 'Subject' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'InstrumentRecord' },
        { action: 'delete', conditions: { groupId: 'group-1' }, subject: 'Session' }
      ]);
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await subjectsService.deleteById('123', { ability, force: true });
      const where = { AND: [accessibleQuery(ability, 'delete', 'Subject')], id: '123' };
      expect(subjectModel.findFirst).toHaveBeenCalledWith({ where });
      expect(prismaClient.subject.delete).toHaveBeenCalledWith({ where });
      expect(prismaClient.instrumentRecord.findMany).toHaveBeenCalledWith({
        select: { id: true },
        where: { AND: [accessibleQuery(ability, 'delete', 'InstrumentRecord')], subjectId: '123' }
      });
      expect(prismaClient.instrumentRecord.deleteMany).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'delete', 'InstrumentRecord')], id: { in: [] }, subjectId: '123' }
      });
      expect(prismaClient.session.deleteMany).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'delete', 'Session')], subjectId: '123' }
      });
    });

    it('should collect files from every authorized record and clean storage only after commit', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.instrumentRecord.findMany.mockResolvedValueOnce([{ id: 'record-1' }, { id: 'record-2' }]);
      const files = [
        { basename: 'file', groupId: 'group-1', id: 'file-1', index: 0, recordId: 'record-1' },
        { basename: 'scan', groupId: null, id: 'file-2', index: 1, recordId: 'record-2' }
      ];
      prismaClient.instrumentRecordFile.findMany.mockResolvedValueOnce(files);
      const commit = Promise.withResolvers<unknown[]>();
      prismaClient.$transaction.mockReturnValueOnce(commit.promise);
      const deletion = subjectsService.deleteById('123', { force: true });
      await vi.waitFor(() => expect(prismaClient.$transaction).toHaveBeenCalledOnce());
      expect(storageService.deleteObjects).not.toHaveBeenCalled();
      commit.resolve([{ count: 2 }, { count: 2 }, { count: 0 }, { count: 0 }, {}]);
      await deletion;
      expect(prismaClient.instrumentRecordFile.findMany).toHaveBeenCalledWith({
        where: { recordId: { in: ['record-1', 'record-2'] } }
      });
      expect(prismaClient.instrumentRecordFile.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['file-1', 'file-2'] } }
      });
      expect(subjectModel.findFirst).toHaveBeenCalledBefore(prismaClient.instrumentRecord.findMany);
      expect(prismaClient.instrumentRecordFile.findMany).toHaveBeenCalledBefore(
        prismaClient.instrumentRecordFile.deleteMany
      );
      expect(storageService.deleteObjects).toHaveBeenCalledWith([
        { groupId: 'group-1', location: { basename: 'file', index: 0 }, recordId: 'record-1' },
        { groupId: null, location: { basename: 'scan', index: 1 }, recordId: 'record-2' }
      ]);
    });

    it('should keep storage intact if any database deletion fails', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.$transaction.mockRejectedValueOnce(new Error('transaction failed'));
      await expect(subjectsService.deleteById('123', { force: true })).rejects.toThrow('transaction failed');
      expect(storageService.deleteObjects).not.toHaveBeenCalled();
    });

    it('should log storage cleanup failure after a successful force deletion', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.instrumentRecord.findMany.mockResolvedValueOnce([{ id: 'record-1' }]);
      prismaClient.instrumentRecordFile.findMany.mockResolvedValueOnce([
        { basename: 'file', groupId: null, id: 'file-1', index: 0, recordId: 'record-1' }
      ]);
      prismaClient.$transaction.mockResolvedValueOnce([{ count: 1 }, { count: 1 }, { count: 0 }, { count: 0 }, {}]);
      const error = new Error('storage failed');
      storageService.deleteObjects.mockRejectedValueOnce(error);
      await expect(subjectsService.deleteById('123', { force: true })).resolves.toEqual({ deletedRecordCount: 1 });
      expect(loggingService.error).toHaveBeenCalledWith(
        expect.objectContaining({
          cause: error,
          details: { files: [{ groupId: null, location: { basename: 'file', index: 0 }, recordId: 'record-1' }] },
          message: expect.stringContaining('orphaned objects require cleanup')
        })
      );
    });

    it('should refuse an inaccessible subject before reading or deleting dependent data', async () => {
      subjectModel.findFirst.mockResolvedValueOnce(null);
      const ability = createAppAbility([
        { action: 'delete', conditions: { groupIds: { has: 'other-group' } }, subject: 'Subject' }
      ]);
      await expect(subjectsService.deleteById('123', { ability, force: true })).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect(prismaClient.instrumentRecord.findMany).not.toHaveBeenCalled();
      expect(prismaClient.instrumentRecordFile.findMany).not.toHaveBeenCalled();
      expect(prismaClient.$transaction).not.toHaveBeenCalled();
      expect(storageService.deleteObjects).not.toHaveBeenCalled();
    });

    it('should leave dependent rows and storage alone when force is false', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await expect(subjectsService.deleteById('123')).resolves.toEqual({ deletedRecordCount: 0 });
      expect(prismaClient.instrumentRecord.findMany).not.toHaveBeenCalled();
      expect(prismaClient.instrumentRecordFile.deleteMany).not.toHaveBeenCalled();
      expect(storageService.deleteObjects).not.toHaveBeenCalled();
    });

    it('should report the records the transaction deleted, rather than the ones it found before it ran', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      prismaClient.instrumentRecord.findMany.mockResolvedValueOnce([{ id: 'record-1' }, { id: 'record-2' }]);
      prismaClient.$transaction.mockResolvedValueOnce([{ count: 0 }, { count: 1 }, { count: 0 }, { count: 0 }, {}]);
      await expect(subjectsService.deleteById('123', { force: true })).resolves.toEqual({ deletedRecordCount: 1 });
    });

    it('should answer a missing subject with a 404 even when the caller holds no rule on records', async () => {
      subjectModel.findFirst.mockResolvedValueOnce(null);
      const ability = createAppAbility([{ action: 'delete', subject: 'Subject' }]);
      await expect(subjectsService.deleteById('123', { ability, force: true })).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('should throw NotFoundException when subject does not exist', async () => {
      subjectModel.findFirst.mockResolvedValueOnce(null);
      await expect(subjectsService.deleteById('123')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findCustomIds', () => {
    const findManyArgs = () => {
      return subjectModel.findMany.mock.lastCall?.[0] as { select: unknown; where: { AND: unknown[] } };
    };

    it('should return only the ids, so no personal information leaves the database', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'group$a' }, { id: 'group$b' }]);
      await expect(subjectsService.findCustomIds('group-1')).resolves.toStrictEqual(['group$a', 'group$b']);
      expect(findManyArgs().select).toStrictEqual({ id: true });
    });

    it('should constrain the query to what the caller may read, so it cannot list subjects from other groups', async () => {
      // An unconditional read rule yields `{}`, which is indistinguishable from no ability at all.
      const ability = createAppAbility([
        { action: 'read', conditions: { groupIds: { hasSome: ['group-1'] } }, subject: 'Subject' }
      ]);
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findCustomIds('group-1', { ability });
      expect(findManyArgs().where.AND[0]).toStrictEqual(accessibleQuery(ability, 'read', 'Subject'));
    });

    it('should exclude subjects outside the requested group', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findCustomIds('group-1');
      expect(findManyArgs().where.AND).toContainEqual({ groupIds: { has: 'group-1' } });
    });

    it('should match a subject missing any one personal-info field, whether null or absent from the document', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findCustomIds('group-1');
      expect(findManyArgs().where.AND).toContainEqual({
        OR: [
          { dateOfBirth: null },
          { dateOfBirth: { isSet: false } },
          { firstName: null },
          { firstName: { isSet: false } },
          { lastName: null },
          { lastName: { isSet: false } },
          { sex: null },
          { sex: { isSet: false } }
        ]
      });
    });

    // The instance may save no names, so such a subject passes the condition above.
    it('should leave out a subject identified by name, told by the shape of its id', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'group$a' }, { id: 'a1'.repeat(32) }]);
      await expect(subjectsService.findCustomIds('group-1')).resolves.toStrictEqual(['group$a']);
    });

    // A group named "cf lab" scopes its custom ids as `cf_lab$…`, which starts as a custom-fields id does.
    it('should tell a custom id from a custom-fields id by its whole shape, not by its prefix', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'cf_lab$a' }, { id: `cf_${'a1'.repeat(32)}` }]);
      await expect(subjectsService.findCustomIds('group-1')).resolves.toStrictEqual(['cf_lab$a']);
    });
  });

  describe('countByIdentificationMethod', () => {
    it('should count every method, reporting zero for one no subject uses', async () => {
      subjectModel.aggregateRaw.mockResolvedValueOnce([
        { _id: 'CUSTOM_ID', count: 4 },
        { _id: 'PERSONAL_INFO', count: 2 }
      ]);
      await expect(subjectsService.countByIdentificationMethod()).resolves.toStrictEqual({
        CUSTOM_FIELDS: 0,
        CUSTOM_ID: 4,
        PERSONAL_INFO: 2
      });
    });

    it('should tell the methods apart by the shape of the id, checking a custom-fields id before a name hash', async () => {
      subjectModel.aggregateRaw.mockResolvedValueOnce([]);
      await subjectsService.countByIdentificationMethod();
      const [{ pipeline }] = subjectModel.aggregateRaw.mock.lastCall as [{ pipeline: any[] }];
      expect(pipeline[0].$group._id.$switch).toStrictEqual({
        branches: [
          { case: { $regexMatch: { input: '$_id', regex: '^cf_[0-9a-f]{64}$' } }, then: 'CUSTOM_FIELDS' },
          { case: { $regexMatch: { input: '$_id', regex: '^[0-9a-f]{64}$' } }, then: 'PERSONAL_INFO' }
        ],
        default: 'CUSTOM_ID'
      });
    });
  });

  describe('hasCustomFieldsSubjects', () => {
    // A custom-fields subject stores no name, so only its id tells it apart from a custom id, and only
    // by its whole shape: a group named "cf lab" scopes its custom ids as `cf_lab$…`.
    it('should look for a subject whose whole id has the custom-fields shape', async () => {
      subjectModel.findRaw.mockResolvedValueOnce([{ _id: `cf_${'a1'.repeat(32)}` }]);
      await expect(subjectsService.hasCustomFieldsSubjects()).resolves.toBe(true);
      expect(subjectModel.findRaw).toHaveBeenCalledWith({
        filter: { _id: { $regex: '^cf_[0-9a-f]{64}$' } },
        options: { limit: 1, projection: { _id: 1 } }
      });
    });

    it('should find none when no id has that shape', async () => {
      subjectModel.findRaw.mockResolvedValueOnce([]);
      await expect(subjectsService.hasCustomFieldsSubjects()).resolves.toBe(false);
    });
  });

  describe('findDefaultGroupCustomIds', () => {
    const findManyArgs = () => {
      return subjectModel.findMany.mock.lastCall?.[0] as { select: unknown; where: { AND: unknown[] } };
    };

    it('should return only the ids, so no personal information leaves the database', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'root$a' }]);
      await expect(subjectsService.findDefaultGroupCustomIds()).resolves.toStrictEqual(['root$a']);
      expect(findManyArgs().select).toStrictEqual({ id: true });
    });

    it('should constrain the query to what the caller may read, so a group manager is not shown other groups’ subjects', async () => {
      const ability = createAppAbility([
        { action: 'read', conditions: { groupIds: { hasSome: ['group-1'] } }, subject: 'Subject' }
      ]);
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findDefaultGroupCustomIds({ ability });
      expect(findManyArgs().where.AND[0]).toStrictEqual(accessibleQuery(ability, 'read', 'Subject'));
    });

    it('should match on the default group scope of the id, so a subject later added to a group is still offered', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findDefaultGroupCustomIds();
      expect(findManyArgs().where.AND).toContainEqual({ id: { gte: 'root$', lt: 'root%' } });
      expect(JSON.stringify(findManyArgs().where)).not.toContain('groupIds');
    });

    it('should leave out an id scoped to a group whose own name starts with the default scope', async () => {
      subjectModel.findMany.mockResolvedValueOnce([{ id: 'root$S001' }, { id: 'root$Lab$S001' }]);
      await expect(subjectsService.findDefaultGroupCustomIds()).resolves.toStrictEqual(['root$S001']);
    });

    it('should match only subjects identified by a custom id, like the per-group lookup', async () => {
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findCustomIds('group-1');
      const [, , groupedCustomIdClause] = findManyArgs().where.AND;
      subjectModel.findMany.mockResolvedValueOnce([]);
      await subjectsService.findDefaultGroupCustomIds();
      expect(findManyArgs().where.AND).toContainEqual(groupedCustomIdClause);
    });
  });

  describe('findById', () => {
    it('should throw a `NotFoundException` if there is no subject with the provided id', async () => {
      subjectModel.findFirst.mockResolvedValueOnce(null);
      await expect(subjectsService.findById('123')).rejects.toBeInstanceOf(NotFoundException);
    });
    it('should return the subject with the provided id if it exists', async () => {
      subjectModel.findFirst.mockResolvedValueOnce({ id: '123' });
      await expect(subjectsService.findById('123')).resolves.toMatchObject({ id: '123' });
    });
  });
});
