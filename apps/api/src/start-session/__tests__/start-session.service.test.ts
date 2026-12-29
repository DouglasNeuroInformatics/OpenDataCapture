import { LoggingService } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import { beforeEach, describe, expect, it } from 'vitest';

import { createAppAbility } from '@/auth/ability.utils';
import { GroupsService } from '@/groups/groups.service';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SessionsService } from '@/sessions/sessions.service';
import { SubjectIdentificationService } from '@/subjects/subject-identification.service';
import { SubjectsService } from '@/subjects/subjects.service';

import { StartSessionService } from '../start-session.service';

const ability = createAppAbility([
  { action: 'create', subject: 'Session' },
  { action: 'create', subject: 'InstrumentRecord' }
]);

const currentUser = { ability, groups: [{ id: 'group-1' }] } as RequestUser;

const sessionDate = new Date('2026-01-01T09:00:00.000Z');

const session = { date: sessionDate, id: 'session-1', subjectId: 'subject-1' };

const details: $StartSessionData = {
  date: sessionDate,
  groupId: 'group-1',
  subjectData: { id: 'subject-1' },
  type: 'IN_PERSON'
};

const answers = { data: { score: 1 }, instrumentId: 'form-1' };

const group = (sessionInstrumentId: null | string) => ({
  id: 'group-1',
  name: 'Group One',
  settings: { sessionInstrumentId }
});

describe('StartSessionService', () => {
  let groupsService: MockedInstance<GroupsService>;
  let instrumentRecordsService: MockedInstance<InstrumentRecordsService>;
  let instrumentsService: MockedInstance<InstrumentsService>;
  let loggingService: MockedInstance<LoggingService>;
  let sessionsService: MockedInstance<SessionsService>;
  let startSessionService: StartSessionService;
  let subjectIdentificationService: MockedInstance<SubjectIdentificationService>;
  let subjectsService: MockedInstance<SubjectsService>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        StartSessionService,
        MockFactory.createForService(GroupsService),
        MockFactory.createForService(InstrumentRecordsService),
        MockFactory.createForService(InstrumentsService),
        MockFactory.createForService(LoggingService),
        MockFactory.createForService(SessionsService),
        MockFactory.createForService(SubjectIdentificationService),
        MockFactory.createForService(SubjectsService)
      ]
    }).compile();
    groupsService = moduleRef.get(GroupsService);
    instrumentRecordsService = moduleRef.get(InstrumentRecordsService);
    instrumentsService = moduleRef.get(InstrumentsService);
    loggingService = moduleRef.get(LoggingService);
    sessionsService = moduleRef.get(SessionsService);
    startSessionService = moduleRef.get(StartSessionService);
    subjectIdentificationService = moduleRef.get(SubjectIdentificationService);
    subjectsService = moduleRef.get(SubjectsService);
    sessionsService.create.mockResolvedValue(session);
    instrumentsService.findById.mockResolvedValue({ id: 'form-1', kind: 'FORM' });
  });

  describe('for a subject identified by the custom fields', () => {
    const customFieldsDetails = { ...details, subjectData: { id: `cf_${'a1'.repeat(32)}` } };

    it('should write nothing when the id came from an earlier definition of the fields', async () => {
      const error = new Error('Changed');
      subjectIdentificationService.assertCurrentCustomFieldsRevision.mockRejectedValueOnce(error);
      await expect(
        startSessionService.start({ ...customFieldsDetails, customFieldsRevision: 'r1' }, currentUser)
      ).rejects.toBe(error);
      expect(subjectIdentificationService.assertCurrentCustomFieldsRevision).toHaveBeenCalledWith('r1');
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should start the session without storing the revision', async () => {
      groupsService.findById.mockResolvedValueOnce(group(null));
      await startSessionService.start({ ...customFieldsDetails, customFieldsRevision: 'r1' }, currentUser);
      expect(sessionsService.create).toHaveBeenCalledWith(customFieldsDetails, { currentUser });
    });
  });

  it('should not ask for a revision when the subject is identified another way', async () => {
    groupsService.findById.mockResolvedValueOnce(group(null));
    await startSessionService.start(details, currentUser);
    expect(subjectIdentificationService.assertCurrentCustomFieldsRevision).not.toHaveBeenCalled();
  });

  it.each([
    { groupId: 'group-1', where: 'in another group' },
    { groupId: null, where: 'outside any group' }
  ])(
    'should refuse to start a session $where for a caller who may create sessions in one group only',
    async ({ groupId }) => {
      groupsService.findById.mockResolvedValueOnce(group(null));
      const elsewhere = createAppAbility([
        { action: 'create', conditions: { groupId: { in: ['group-2'] } }, subject: 'Session' }
      ]);
      await expect(
        startSessionService.start({ ...details, groupId }, { ...currentUser, ability: elsewhere })
      ).rejects.toThrow(ForbiddenException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    }
  );

  describe('in a group requiring no session instrument', () => {
    beforeEach(() => {
      groupsService.findById.mockResolvedValue(group(null));
    });

    it("should create the session within the caller's ability", async () => {
      await expect(startSessionService.start(details, currentUser)).resolves.toBe(session);
      expect(groupsService.findById).toHaveBeenCalledWith('group-1', { ability });
      expect(sessionsService.create).toHaveBeenCalledWith(details, { currentUser });
    });

    it('should refuse answers to a session instrument rather than drop them, so a misconfigured client is noticed', async () => {
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toThrow(UnprocessableEntityException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });
  });

  describe('outside any group', () => {
    it('should create the session without looking up a group', async () => {
      await startSessionService.start({ ...details, groupId: null }, currentUser);
      expect(groupsService.findById).not.toHaveBeenCalled();
      expect(sessionsService.create).toHaveBeenCalledWith({ ...details, groupId: null }, { currentUser });
    });

    it('should refuse answers to a session instrument, since no group requires one', async () => {
      await expect(
        startSessionService.start({ ...details, groupId: null, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toThrow(UnprocessableEntityException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });
  });

  describe('in a group requiring a session instrument', () => {
    beforeEach(() => {
      groupsService.findById.mockResolvedValue(group('form-1'));
    });

    it('should refuse to start a session without the answers', async () => {
      await expect(startSessionService.start(details, currentUser)).rejects.toThrow(UnprocessableEntityException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should refuse answers to any instrument but the one the group requires', async () => {
      await expect(
        startSessionService.start(
          { ...details, sessionInstrumentAnswers: { ...answers, instrumentId: 'form-2' } },
          currentUser
        )
      ).rejects.toThrow(UnprocessableEntityException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should refuse a caller who may not create records, since the session would bring one with it', async () => {
      const sessionOnly = createAppAbility([{ action: 'create', subject: 'Session' }]);
      await expect(
        startSessionService.start(
          { ...details, sessionInstrumentAnswers: answers },
          { ...currentUser, ability: sessionOnly }
        )
      ).rejects.toThrow(ForbiddenException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should refuse a caller who may create records only in other groups, since the record goes in this one', async () => {
      const elsewhere = createAppAbility([
        { action: 'create', subject: 'Session' },
        { action: 'create', conditions: { groupId: { in: ['group-2'] } }, subject: 'InstrumentRecord' }
      ]);
      await expect(
        startSessionService.start(
          { ...details, sessionInstrumentAnswers: answers },
          { ...currentUser, ability: elsewhere }
        )
      ).rejects.toThrow(ForbiddenException);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should refuse answers the instrument rejects before creating anything, so no subject is left behind', async () => {
      const rejection = new UnprocessableEntityException('invalid');
      instrumentRecordsService.parseData.mockImplementationOnce(() => {
        throw rejection;
      });
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toBe(rejection);
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it("should look the instrument up within the caller's ability and the session's group", async () => {
      await startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser);
      expect(instrumentsService.findById).toHaveBeenCalledWith('form-1', { ability }, ['group-1']);
    });

    it('should create the record of the answers in the new session, dated as the session is', async () => {
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).resolves.toBe(session);
      expect(sessionsService.create).toHaveBeenCalledWith(details, { currentUser });
      expect(instrumentRecordsService.create).toHaveBeenCalledWith(
        {
          data: answers.data,
          date: sessionDate,
          groupId: 'group-1',
          instrumentId: 'form-1',
          sessionId: 'session-1',
          subjectId: 'subject-1'
        },
        { ability }
      );
    });

    it('should delete the session and the subject it created when its record cannot be created, so none is kept', async () => {
      const failure = new Error('write failed');
      subjectsService.findGroupIds.mockResolvedValueOnce(null);
      instrumentRecordsService.create.mockRejectedValueOnce(failure);
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toBe(failure);
      expect(sessionsService.deleteById).toHaveBeenCalledWith('session-1');
      expect(subjectsService.deleteById).toHaveBeenCalledWith('subject-1');
    });

    it('should keep a subject already in the group when its record cannot be created', async () => {
      const failure = new Error('write failed');
      subjectsService.findGroupIds.mockResolvedValueOnce(['group-1']);
      instrumentRecordsService.create.mockRejectedValueOnce(failure);
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toBe(failure);
      expect(sessionsService.deleteById).toHaveBeenCalledWith('session-1');
      expect(subjectsService.deleteById).not.toHaveBeenCalled();
      expect(subjectsService.removeAddedGroup).not.toHaveBeenCalled();
    });

    // Otherwise the group's members could read a subject that has no session in it.
    it('should take back the group the session added to an existing subject when its record cannot be created', async () => {
      subjectsService.findGroupIds.mockResolvedValueOnce(['group-2']);
      sessionsService.count.mockResolvedValueOnce(0);
      instrumentRecordsService.create.mockRejectedValueOnce(new Error('write failed'));
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toThrow('write failed');
      expect(subjectsService.deleteById).not.toHaveBeenCalled();
      expect(sessionsService.count).toHaveBeenCalledWith({ groupId: 'group-1', subjectId: 'subject-1' });
      expect(subjectsService.removeAddedGroup).toHaveBeenCalledWith('subject-1', {
        groupId: 'group-1',
        groupIdsBefore: ['group-2']
      });
    });

    it('should keep the group on an existing subject while another session of it is in the group, which a concurrent start added', async () => {
      subjectsService.findGroupIds.mockResolvedValueOnce(['group-2']);
      sessionsService.count.mockResolvedValueOnce(1);
      instrumentRecordsService.create.mockRejectedValueOnce(new Error('write failed'));
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toThrow('write failed');
      expect(sessionsService.deleteById).toHaveBeenCalledWith('session-1');
      expect(subjectsService.removeAddedGroup).not.toHaveBeenCalled();
    });

    it("should read the subject's groups before the session adds to them, so the rollback knows what the session added", async () => {
      await startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser);
      expect(subjectsService.findGroupIds.mock.invocationCallOrder[0]).toBeLessThan(
        sessionsService.create.mock.invocationCallOrder[0]!
      );
    });

    it("should report the record's failure, not the rollback's, and log the rollback's", async () => {
      const failure = new Error('write failed');
      subjectsService.findGroupIds.mockResolvedValueOnce(null);
      instrumentRecordsService.create.mockRejectedValueOnce(failure);
      const rollbackFailure = new Error('delete failed');
      sessionsService.deleteById.mockRejectedValueOnce(rollbackFailure);
      await expect(
        startSessionService.start({ ...details, sessionInstrumentAnswers: answers }, currentUser)
      ).rejects.toBe(failure);
      expect(loggingService.error).toHaveBeenCalledExactlyOnceWith(
        new Error("Failed to roll back session 'session-1' after its session instrument record failed", {
          cause: rollbackFailure
        })
      );
    });
  });
});
