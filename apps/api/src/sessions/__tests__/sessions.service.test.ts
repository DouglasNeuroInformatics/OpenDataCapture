import { getModelToken, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { ConflictException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { accessibleQuery, createAppAbility } from '@/auth/ability.utils';
import { GroupsService } from '@/groups/groups.service';
import { SubjectsService } from '@/subjects/subjects.service';
import { UsersService } from '@/users/users.service';

import { SessionsService } from '../sessions.service';

describe('SessionsService', () => {
  let sessionsService: SessionsService;
  let sessionModel: MockedInstance<Model<'Session'>>;
  let groupsService: MockedInstance<GroupsService>;
  let subjectsService: MockedInstance<SubjectsService>;
  let usersService: MockedInstance<UsersService>;

  const entry = (id: string) => ({ date: new Date(), subjectData: { id } });

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        SessionsService,
        MockFactory.createForModelToken(getModelToken('Session')),
        MockFactory.createForService(GroupsService),
        MockFactory.createForService(LoggingService),
        MockFactory.createForService(SubjectsService),
        MockFactory.createForService(UsersService)
      ]
    }).compile();

    sessionsService = moduleRef.get(SessionsService);
    sessionModel = moduleRef.get(getModelToken('Session'));
    groupsService = moduleRef.get(GroupsService);
    subjectsService = moduleRef.get(SubjectsService);
    usersService = moduleRef.get(UsersService);

    subjectsService.createMany.mockResolvedValue([] as any);
    subjectsService.addGroupForSubjects.mockResolvedValue({ count: 0 } as any);
    sessionModel.createMany.mockResolvedValue({ count: 1 } as any);
    sessionModel.findMany.mockImplementation(({ where }: any) => {
      return Promise.resolve(where.id.in.map((id: string) => ({ id })));
    });
  });

  describe('createMany', () => {
    it('should not touch the database when there are no entries', async () => {
      await expect(sessionsService.createMany({ entries: [], groupId: null, type: 'RETROSPECTIVE' })).resolves.toEqual(
        []
      );
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });

    // A session whose groupId is unset is invisible to a group manager, whose Session rule is
    // { groupId: { in: [...] } }, and uncounted by every group-scoped query.
    it('should set the groupId on a session for a subject that is already a member of the group', async () => {
      groupsService.findById.mockResolvedValueOnce({ id: 'group-1' } as any);

      await sessionsService.createMany({
        entries: [entry('subject-1')],
        groupId: 'group-1',
        type: 'RETROSPECTIVE'
      });

      expect(sessionModel.createMany.mock.lastCall?.[0]).toMatchObject({ data: [{ groupId: 'group-1' }] });
    });

    // The batched path once handed over only the ids, so a new subject lost the demographics its
    // first session named.
    it('should hand every subject over with the demographics its session names', async () => {
      const subjectData = {
        dateOfBirth: new Date('1990-05-17T00:00:00.000Z'),
        firstName: 'Ada',
        id: 'subject-1',
        lastName: 'Lovelace',
        sex: 'FEMALE' as const
      };

      await sessionsService.createMany({
        entries: [{ date: new Date(), subjectData }],
        groupId: null,
        type: 'IN_PERSON'
      });

      expect(subjectsService.createMany).toHaveBeenCalledExactlyOnceWith([subjectData]);
    });

    it('should associate the batch with the group in a single write', async () => {
      groupsService.findById.mockResolvedValueOnce({ id: 'group-1' } as any);

      await sessionsService.createMany({
        entries: [entry('subject-1'), entry('subject-2')],
        groupId: 'group-1',
        type: 'RETROSPECTIVE'
      });

      // Every subject is handed over; which of them actually need the write is decided by the query
      // `SubjectsService` builds, not by a membership list read here.
      expect(subjectsService.addGroupForSubjects).toHaveBeenCalledExactlyOnceWith(
        ['subject-1', 'subject-2'],
        'group-1'
      );
    });

    it('should not associate anything when no group was supplied', async () => {
      await sessionsService.createMany({ entries: [entry('subject-1')], groupId: null, type: 'RETROSPECTIVE' });

      expect(groupsService.findById).not.toHaveBeenCalled();
      expect(subjectsService.addGroupForSubjects).not.toHaveBeenCalled();
    });

    it('should return the sessions in the order the entries were given, so callers can pair by index', async () => {
      // The read-back is a findMany, which is free to return documents in any order.
      sessionModel.findMany.mockImplementationOnce(({ where }: any) => {
        return Promise.resolve([...where.id.in].reverse().map((id: string) => ({ id })));
      });

      const sessions = await sessionsService.createMany({
        entries: [entry('subject-a'), entry('subject-b')],
        groupId: null,
        type: 'RETROSPECTIVE'
      });

      const [call] = sessionModel.createMany.mock.lastCall as [{ data: { id: string; subjectId: string }[] }];
      expect(sessions.map((session) => session.id)).toStrictEqual(call.data.map((session) => session.id));
      expect(call.data.map((session) => session.subjectId)).toStrictEqual(['subject-a', 'subject-b']);
    });

    it('should create every session in one call rather than one call per entry', async () => {
      const entries = Array.from({ length: 20 }, (_, i) => entry(`subject-${i}`));

      await sessionsService.createMany({ entries, groupId: null, type: 'RETROSPECTIVE' });

      expect(sessionModel.createMany).toHaveBeenCalledOnce();
      expect(sessionModel.createMany.mock.lastCall?.[0].data).toHaveLength(20);
    });

    it('should resolve the user once for the whole batch and stamp it on every session', async () => {
      const entries = [entry('subject-a'), entry('subject-b')];
      usersService.findByUsername.mockResolvedValueOnce({ id: 'user-1', username: 'someone' } as any);

      await sessionsService.createMany({ entries, groupId: null, type: 'RETROSPECTIVE', username: 'someone' });

      expect(usersService.findByUsername).toHaveBeenCalledOnce();
      expect(sessionModel.createMany.mock.lastCall?.[0]).toMatchObject({
        data: [{ userId: 'user-1' }, { userId: 'user-1' }]
      });
    });

    it('should look the group up with the caller ability, so a group they cannot read is refused', async () => {
      const ability = createAppAbility([{ action: 'read', conditions: { id: { in: ['group-1'] } }, subject: 'Group' }]);
      groupsService.findById.mockResolvedValueOnce({ id: 'group-1' } as any);

      await sessionsService.createMany(
        { entries: [entry('subject-1')], groupId: 'group-1', type: 'RETROSPECTIVE' },
        { currentUser: { ability } as RequestUser }
      );

      expect(groupsService.findById).toHaveBeenCalledWith('group-1', { ability });
    });

    it('should write nothing when the caller may not read the group', async () => {
      groupsService.findById.mockRejectedValueOnce(new NotFoundException());

      await expect(
        sessionsService.createMany({ entries: [entry('subject-1')], groupId: 'group-2', type: 'RETROSPECTIVE' })
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(subjectsService.createMany).not.toHaveBeenCalled();
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });

    it("should check the batch's subject ids for the caller, and write nothing when one is refused", async () => {
      const currentUser = { ability: createAppAbility([{ action: 'read', subject: 'Subject' }]) } as RequestUser;
      subjectsService.assertCustomIdsUsable.mockRejectedValueOnce(new ConflictException());

      await expect(
        sessionsService.createMany(
          {
            entries: [entry('subject-1'), entry('subject-2'), entry('subject-1')],
            groupId: null,
            type: 'RETROSPECTIVE'
          },
          { currentUser }
        )
      ).rejects.toBeInstanceOf(ConflictException);

      expect(subjectsService.assertCustomIdsUsable).toHaveBeenCalledExactlyOnceWith(['subject-1', 'subject-2'], {
        currentUser,
        group: null
      });
      expect(subjectsService.createMany).not.toHaveBeenCalled();
      expect(subjectsService.addGroupForSubjects).not.toHaveBeenCalled();
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });

    it('should leave the subject ids of a caller inside the api unchecked, since it acts for no user', async () => {
      await sessionsService.createMany({ entries: [entry('subject-1')], groupId: null, type: 'REMOTE' });
      expect(subjectsService.assertCustomIdsUsable).not.toHaveBeenCalled();
      expect(sessionModel.createMany).toHaveBeenCalledOnce();
    });

    it('should look the user up among the users the caller may read, so a caller cannot name anyone', async () => {
      const ability = createAppAbility([{ action: 'read', conditions: { id: 'user-1' }, subject: 'User' }]);
      usersService.findByUsername.mockResolvedValueOnce({ id: 'user-1', username: 'someone' } as any);

      await sessionsService.createMany(
        { entries: [entry('subject-1')], groupId: null, type: 'RETROSPECTIVE', username: 'someone' },
        { currentUser: { ability } as RequestUser }
      );

      expect(usersService.findByUsername).toHaveBeenCalledWith('someone', { ability });
    });

    it('should refuse a username it cannot find rather than create sessions with no user', async () => {
      usersService.findByUsername.mockRejectedValueOnce(new NotFoundException());

      await expect(
        sessionsService.createMany({
          entries: [entry('subject-1')],
          groupId: null,
          type: 'RETROSPECTIVE',
          username: 'nobody'
        })
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(subjectsService.createMany).not.toHaveBeenCalled();
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });

    // Without this, a session missing from the read-back would be handed to the caller as
    // `undefined` typed `Session`, and `POST /sessions` would answer 201 with an empty body.
    it('should throw rather than return a gap when the read-back misses a created session', async () => {
      sessionModel.findMany.mockImplementationOnce(({ where }: any) => {
        return Promise.resolve(where.id.in.slice(1).map((id: string) => ({ id })));
      });

      await expect(
        sessionsService.createMany({
          entries: [entry('subject-a'), entry('subject-b')],
          groupId: null,
          type: 'RETROSPECTIVE'
        })
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it('should delete the sessions it inserted when the read-back fails, since the caller never receives them to roll back', async () => {
      sessionModel.findMany.mockRejectedValueOnce(new Error('read-back failed'));

      await expect(
        sessionsService.createMany({
          entries: [entry('subject-a'), entry('subject-b')],
          groupId: null,
          type: 'RETROSPECTIVE'
        })
      ).rejects.toThrow('read-back failed');

      const [{ data }] = sessionModel.createMany.mock.lastCall as [{ data: { id: string }[] }];
      expect(sessionModel.deleteMany).toHaveBeenCalledWith({
        where: { AND: [{}], id: { in: data.map((session) => session.id) } }
      });
    });
  });

  describe('createMany with requireExistingSubjects', () => {
    it('should not create any subject, and should create the sessions when every subject exists', async () => {
      subjectsService.count.mockResolvedValueOnce(2);

      await sessionsService.createMany(
        { entries: [entry('subject-a'), entry('subject-b'), entry('subject-a')], groupId: null, type: 'REMOTE' },
        { requireExistingSubjects: true }
      );

      expect(subjectsService.count).toHaveBeenCalledWith({ id: { in: ['subject-a', 'subject-b'] } });
      expect(subjectsService.createMany).not.toHaveBeenCalled();
      expect(sessionModel.createMany).toHaveBeenCalledOnce();
    });

    it('should refuse, and write nothing, when a subject has been deleted', async () => {
      subjectsService.count.mockResolvedValueOnce(0);

      await expect(
        sessionsService.createMany(
          { entries: [entry('subject-a')], groupId: null, type: 'REMOTE' },
          { requireExistingSubjects: true }
        )
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(subjectsService.createMany).not.toHaveBeenCalled();
      expect(subjectsService.addGroupForSubjects).not.toHaveBeenCalled();
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('should return the single session created for the entry', async () => {
      groupsService.findById.mockResolvedValueOnce({ id: 'group-1' } as any);

      const session = await sessionsService.create({
        date: new Date(),
        groupId: 'group-1',
        subjectData: { id: 'subject-1' },
        type: 'IN_PERSON'
      });

      expect(sessionModel.createMany.mock.lastCall?.[0]).toMatchObject({
        data: [{ groupId: 'group-1', subjectId: 'subject-1', type: 'IN_PERSON' }]
      });
      expect(session.id).toBe(sessionModel.createMany.mock.lastCall?.[0].data[0].id);
    });
  });

  describe('in a transaction', () => {
    it('should create the session and read it back on the transaction it is given, since only that sees it', async () => {
      const transaction = { session: { createMany: vi.fn(), findMany: vi.fn(sessionModel.findMany) } };
      await sessionsService.create(
        { date: new Date(), groupId: null, subjectData: { id: 'subject-1' }, type: 'REMOTE' },
        { transaction: transaction as any }
      );
      expect(transaction.session.createMany).toHaveBeenCalledOnce();
      expect(transaction.session.findMany).toHaveBeenCalledOnce();
      expect(sessionModel.createMany).not.toHaveBeenCalled();
    });

    it('should find a session on the transaction it is given, since it may have been created there', async () => {
      const transaction = { session: { findFirst: vi.fn().mockResolvedValue({ id: 'session-1' }) } };
      await expect(sessionsService.findById('session-1', { transaction: transaction as any })).resolves.toEqual({
        id: 'session-1'
      });
    });
  });

  describe('count', () => {
    it('should count only the sessions the caller may read that match the filter', async () => {
      const ability = createAppAbility([{ action: 'read', conditions: { groupId: 'group-1' }, subject: 'Session' }]);
      sessionModel.count.mockResolvedValueOnce(3);

      await expect(sessionsService.count({ type: 'REMOTE' }, { ability })).resolves.toBe(3);
      expect(sessionModel.count).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'read', 'Session'), { type: 'REMOTE' }] }
      });
    });

    it('should count every session when given no filter', async () => {
      sessionModel.count.mockResolvedValueOnce(5);

      await expect(sessionsService.count()).resolves.toBe(5);
      expect(sessionModel.count).toHaveBeenCalledWith({ where: { AND: [{}, {}] } });
    });
  });

  describe('deleteById', () => {
    it('should delete the session only within what the caller may delete', async () => {
      const ability = createAppAbility([{ action: 'delete', conditions: { groupId: 'group-1' }, subject: 'Session' }]);

      await sessionsService.deleteById('session-1', { ability });

      expect(sessionModel.delete).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'delete', 'Session')], id: 'session-1' }
      });
    });

    it('should delete the session unconditionally when no ability is given', async () => {
      await sessionsService.deleteById('session-1');
      expect(sessionModel.delete).toHaveBeenCalledWith({ where: { AND: [{}], id: 'session-1' } });
    });
  });

  describe('findAllIncludeUsernames', () => {
    it('should return the group sessions with their subject and the username of who ran them', async () => {
      const sessions = [{ id: 'session-1', subject: { id: 'subject-1' }, user: { username: 'jdoe' } }];
      sessionModel.findMany.mockResolvedValueOnce(sessions as any);

      await expect(sessionsService.findAllIncludeUsernames('group-1')).resolves.toBe(sessions);
      expect(sessionModel.findMany).toHaveBeenCalledWith({
        include: { subject: true, user: { select: { username: true } } },
        where: { AND: [{}, { groupId: 'group-1' }] }
      });
    });

    it('should report a group with no sessions as not found', async () => {
      sessionModel.findMany.mockResolvedValueOnce([]);
      await expect(sessionsService.findAllIncludeUsernames('group-1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findById', () => {
    it('should return the session when the caller may read it', async () => {
      const ability = createAppAbility([{ action: 'read', conditions: { groupId: 'group-1' }, subject: 'Session' }]);
      sessionModel.findFirst.mockResolvedValueOnce({ id: 'session-1' } as any);

      await expect(sessionsService.findById('session-1', { ability })).resolves.toEqual({ id: 'session-1' });
      expect(sessionModel.findFirst).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(ability, 'read', 'Session')], id: 'session-1' }
      });
    });

    it('should report a session that does not exist or cannot be read as not found', async () => {
      sessionModel.findFirst.mockResolvedValueOnce(null);
      await expect(sessionsService.findById('missing')).rejects.toThrowError(
        new NotFoundException('Failed to find session with ID: missing')
      );
    });
  });

  describe('findRecordableById', () => {
    const groups = [{ id: 'group-1' }] as RequestUser['groups'];
    const reader = {
      ability: createAppAbility([
        { action: 'create', subject: 'InstrumentRecord' },
        { action: 'read', conditions: { groupId: { in: ['group-1'] } }, subject: 'Session' }
      ]),
      groups,
      id: 'user-1'
    } as RequestUser;
    /** An account granted what administering an instrument calls for, which does not include reading sessions. */
    const nonReader = {
      ability: createAppAbility([{ action: 'create', subject: 'InstrumentRecord' }]),
      groups,
      id: 'user-1'
    } as RequestUser;

    const find = (currentUser: RequestUser, session: null | { groupId: null | string; userId: null | string }) => {
      sessionModel.findFirst.mockResolvedValueOnce(session);
      return sessionsService.findRecordableById('session-1', currentUser);
    };

    it('should find a session the caller can read, whoever started it', async () => {
      const session = { groupId: 'group-1', userId: 'user-2' };
      await expect(find(reader, session)).resolves.toBe(session);
    });

    it('should find a session the caller started in their own group, even when they cannot read sessions', async () => {
      const session = { groupId: 'group-1', userId: 'user-1' };
      await expect(find(nonReader, session)).resolves.toBe(session);
    });

    it('should find a session without a group for a caller who belongs to none', async () => {
      const session = { groupId: null, userId: null };
      await expect(find({ ...nonReader, groups: [] }, session)).resolves.toBe(session);
    });

    it.each([
      { currentUser: reader, session: { groupId: 'group-2', userId: 'user-2' }, what: "another group's session" },
      {
        currentUser: reader,
        session: { groupId: 'group-2', userId: 'user-1' },
        what: 'a session the caller started in a group they have since left'
      },
      {
        currentUser: reader,
        session: { groupId: null, userId: 'user-1' },
        what: 'a session without a group for a caller who belongs to one'
      },
      {
        currentUser: nonReader,
        session: { groupId: 'group-1', userId: 'user-2' },
        what: "a colleague's session for a caller who cannot read sessions"
      },
      { currentUser: reader, session: null, what: 'a session that does not exist' }
    ])('should not find $what', async ({ currentUser, session }) => {
      await expect(find(currentUser, session)).resolves.toBeNull();
    });
  });
});
