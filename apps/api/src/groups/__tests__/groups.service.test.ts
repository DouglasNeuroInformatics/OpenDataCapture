import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { getModelToken, PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { createAppAbility } from '@/auth/ability.utils';
import { InstrumentsService } from '@/instruments/instruments.service';

import { GroupsService } from '../groups.service';

const admin = {
  ability: createAppAbility([{ action: 'manage', subject: 'all' }]),
  id: 'admin-1'
} as RequestUser;

const manager = {
  ability: createAppAbility([{ action: 'manage', conditions: { id: { in: ['123'] } }, subject: 'Group' }]),
  id: 'manager-1'
} as RequestUser;

/** A minimal template satisfying `$GroupEmailTemplate`, which requires renderable content. */
const template = (id: string, name: string) => ({
  body: { en: 'Link {{url}}' },
  id,
  name,
  subject: { en: 'Subject' }
});

describe('GroupsService', () => {
  let auditLogger: MockedInstance<AuditLogger>;
  let groupsService: GroupsService;
  let groupModel: MockedInstance<Model<'Group'>>;
  let instrumentModel: MockedInstance<Model<'Instrument'>>;
  let instrumentsService: MockedInstance<InstrumentsService>;

  beforeEach(async () => {
    const setupState = { updateMany: vi.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        GroupsService,
        {
          inject: [getModelToken('Group')],
          provide: PRISMA_CLIENT_TOKEN,
          useFactory: (group: Model<'Group'>) => ({
            $transaction: (run: (transaction: unknown) => Promise<unknown>) => run({ group, setupState })
          })
        },
        MockFactory.createForModelToken(getModelToken('Group')),
        MockFactory.createForModelToken(getModelToken('Instrument')),
        MockFactory.createForService(AuditLogger),
        MockFactory.createForService(InstrumentsService)
      ]
    }).compile();
    auditLogger = moduleRef.get(AuditLogger);
    groupModel = moduleRef.get(getModelToken('Group'));
    instrumentModel = moduleRef.get(getModelToken('Instrument'));
    groupsService = moduleRef.get(GroupsService);
    instrumentsService = moduleRef.get(InstrumentsService);
    groupModel.findMany.mockResolvedValue([]);
    instrumentModel.findMany.mockResolvedValue([]);
  });

  describe('create', () => {
    it('should call the group model', async () => {
      await groupsService.create({ name: 'Test Group', type: 'CLINICAL' });
      expect(groupModel.create.mock.lastCall?.[0]).toMatchObject({ data: { name: 'Test Group' } });
    });

    it('should connect only shared non-repo instruments, matching an absent field as well as a null one, so an uploaded instrument is not skipped', async () => {
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'manual-1' }, { id: 'manual-2' }]);
      await groupsService.create({ name: 'Test Group', type: 'CLINICAL' });
      expect(instrumentModel.findMany).toHaveBeenCalledWith({
        where: {
          AND: [
            { OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }] },
            { OR: [{ sourceRepoId: null }, { sourceRepoId: { isSet: false } }] }
          ]
        }
      });
      expect(groupModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { accessibleInstruments: { connect: [{ id: 'manual-1' }, { id: 'manual-2' }] } }
      });
    });

    it('should identify subjects by personal information by default in a clinical group', async () => {
      await groupsService.create({ name: 'Test Group', type: 'CLINICAL' });
      expect(groupModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { settings: { defaultIdentificationMethod: 'PERSONAL_INFO' } }
      });
    });

    it('should identify subjects by custom id by default in a research group', async () => {
      await groupsService.create({ name: 'Test Group', type: 'RESEARCH' });
      expect(groupModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { settings: { defaultIdentificationMethod: 'CUSTOM_ID' } }
      });
    });

    it('should let explicit settings override the default identification method', async () => {
      await groupsService.create({
        name: 'Test Group',
        settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
        type: 'CLINICAL'
      });
      expect(groupModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { settings: { defaultIdentificationMethod: 'CUSTOM_ID' } }
      });
    });

    it('should throw a ConflictException if a group with the same name already exists in the db', async () => {
      groupModel.findMany.mockResolvedValueOnce([{ name: 'Test Group' }]);
      await expect(groupsService.create({ name: 'Test Group', type: 'CLINICAL' })).rejects.toBeInstanceOf(
        ConflictException
      );
    });

    it.each([
      ['My_Group', 'My Group'],
      ['My Group', 'My_Group']
    ])(
      "should refuse to create '%s' when '%s' exists, since one custom id would name the same subject in both",
      async (name, existingName) => {
        groupModel.findMany.mockResolvedValueOnce([{ name: 'Other Group' }, { name: existingName }]);
        await expect(groupsService.create({ name, type: 'RESEARCH' })).rejects.toThrow(
          `The group name '${existingName}' is already in use`
        );
        expect(groupModel.create).not.toHaveBeenCalled();
      }
    );

    it('should refuse the name that scopes the custom ids entered with no group, though no group has it', async () => {
      await expect(groupsService.create({ name: DEFAULT_GROUP_NAME, type: 'RESEARCH' })).rejects.toBeInstanceOf(
        ConflictException
      );
      expect(groupModel.create).not.toHaveBeenCalled();
    });
  });

  describe('archiveById', () => {
    it('should set archivedAt rather than delete the group, so everything naming it keeps a real owner', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: null, id: '123' });
      await groupsService.archiveById('123', admin);
      expect(groupModel.update.mock.lastCall?.[0].data.archivedAt).toBeInstanceOf(Date);
      expect(groupModel.update.mock.lastCall?.[0].where).toMatchObject({ id: '123' });
    });

    it('should return the archived group', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: null, id: '123' });
      groupModel.update.mockResolvedValueOnce({ archivedAt: new Date(), id: '123' });
      await expect(groupsService.archiveById('123', admin)).resolves.toMatchObject({ archivedAt: expect.any(Date) });
    });

    it("should restrict the archive to groups the caller's ability may update", async () => {
      const currentUser = {
        ability: createAppAbility([{ action: 'update', conditions: { id: 'group-1' }, subject: 'Group' }]),
        id: 'user-1'
      } as RequestUser;
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: null, id: '123' });
      await groupsService.archiveById('123', currentUser);
      const where = { AND: [{ OR: [{ id: 'group-1' }] }], id: '123' };
      expect(groupModel.findFirst.mock.lastCall?.[0]).toEqual({ where });
      expect(groupModel.update.mock.lastCall?.[0].where).toEqual(where);
    });

    it('should throw a NotFoundException when no accessible group has the provided id', async () => {
      groupModel.findFirst.mockResolvedValueOnce(null);
      await expect(groupsService.archiveById('123', admin)).rejects.toBeInstanceOf(NotFoundException);
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    it('should record the archive in the audit log under the group', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: null, id: '123' });
      await groupsService.archiveById('123', admin);
      expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('ARCHIVE', 'GROUP', {
        groupId: '123',
        userId: 'admin-1'
      });
    });

    it('should leave an archived group alone, so it keeps the date it was first archived', async () => {
      const group = { archivedAt: new Date('2026-01-01T00:00:00.000Z'), id: '123' };
      groupModel.findFirst.mockResolvedValueOnce(group);
      await expect(groupsService.archiveById('123', admin)).resolves.toBe(group);
      expect(groupModel.update).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    });
  });

  describe('unarchiveById', () => {
    it('should clear archivedAt to return the group to service', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: new Date(), id: '123' });
      await groupsService.unarchiveById('123', admin);
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({ data: { archivedAt: null }, where: { id: '123' } });
    });

    it('should record the unarchive in the audit log under the group', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: new Date(), id: '123' });
      await groupsService.unarchiveById('123', admin);
      expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('UNARCHIVE', 'GROUP', {
        groupId: '123',
        userId: 'admin-1'
      });
    });

    it('should leave a group that is not archived alone, since there is nothing to undo', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ archivedAt: null, id: '123' });
      await groupsService.unarchiveById('123', admin);
      expect(groupModel.update).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    });
  });

  describe('updateById', () => {
    /** The id lists every stored group carries, which the logged diff compares. */
    const groupRow = (fields: object) => ({ accessibleInstrumentIds: [], instrumentRepoIds: [], ...fields });

    beforeEach(() => {
      groupModel.update.mockResolvedValue(groupRow({ name: 'Test Group', settings: {} }));
    });

    it('should record the fields the update changed, in the group it changed', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({
          accessibleInstrumentIds: ['a', 'b'],
          settings: {},
          type: 'CLINICAL'
        })
      );
      groupModel.update.mockResolvedValueOnce(
        groupRow({ accessibleInstrumentIds: ['b', 'a'], settings: {}, type: 'RESEARCH' })
      );
      await groupsService.updateById('123', { type: 'RESEARCH' }, admin);
      expect(auditLogger.logUpdate).toHaveBeenCalledExactlyOnceWith('GROUP', ['type'], {
        groupId: '123',
        userId: admin.id
      });
    });

    it("should name only the fields the write sets, since a change in any other is another writer's", async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ accessibleInstrumentIds: ['a', 'b'], settings: {}, type: 'CLINICAL', userIds: ['user-1'] })
      );
      groupModel.update.mockResolvedValueOnce(
        groupRow({
          accessibleInstrumentIds: ['a'],
          archivedAt: new Date(),
          settings: {},
          subjectIds: ['subject-1'],
          type: 'RESEARCH',
          userIds: ['user-1', 'user-2']
        })
      );
      await groupsService.updateById('123', { type: 'RESEARCH' }, admin);
      expect(auditLogger.logUpdate.mock.lastCall?.[1]).toEqual(['type']);
    });

    it('should record no update that lost to a concurrent edit', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-01T00:00:00Z') })
      );
      groupModel.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('No record was found for an update', {
          clientVersion: '6.19.3',
          code: 'P2025'
        })
      );
      await expect(
        groupsService.updateById('123', { expectedUpdatedAt: new Date('2026-07-01T00:00:00Z') }, admin)
      ).rejects.toBeInstanceOf(ConflictException);
      expect(auditLogger.logUpdate).not.toHaveBeenCalled();
    });

    it('should throw a NotFoundException when no accessible group has the provided id', async () => {
      groupModel.findFirst.mockResolvedValueOnce(null);
      await expect(groupsService.updateById('123', { settings: {} }, admin)).rejects.toBeInstanceOf(NotFoundException);
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    it('should set the instrumentRepos relation from instrumentRepoIds', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ name: 'Test Group', settings: {} }));
      await groupsService.updateById('123', { instrumentRepoIds: ['repo-1', 'repo-2'] }, admin);
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({
        data: { instrumentRepos: { set: [{ id: 'repo-1' }, { id: 'repo-2' }] } }
      });
    });

    it.each([[['repo-1']], [[]]])(
      'should refuse the instrumentRepoIds %j from a group manager, who could otherwise grant themselves access to any repository',
      async (instrumentRepoIds) => {
        groupModel.findFirst.mockResolvedValueOnce(groupRow({ name: 'Test Group', settings: {} }));
        await expect(groupsService.updateById('123', { instrumentRepoIds }, manager)).rejects.toBeInstanceOf(
          ForbiddenException
        );
        expect(groupModel.update).not.toHaveBeenCalled();
      }
    );

    it('should let a group manager change the rest of their group, since only its repositories are for an administrator', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ name: 'Test Group', settings: {} }));
      await groupsService.updateById('123', { type: 'RESEARCH' }, manager);
      expect(groupModel.update).toHaveBeenCalledOnce();
    });

    it('should drop accessibleInstrumentIds that no longer exist before setting the relation', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ name: 'Test Group', settings: {} }));
      // 'deleted' was removed since the client loaded the group and must not reach the relation set.
      instrumentModel.findMany.mockResolvedValueOnce([{ id: 'live-1' }, { id: 'live-2' }]);
      await groupsService.updateById('123', { accessibleInstrumentIds: ['live-1', 'deleted', 'live-2'] }, admin);
      expect(instrumentModel.findMany).toHaveBeenCalledWith({
        select: { id: true },
        where: {
          id: { in: ['live-1', 'deleted', 'live-2'] },
          OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }, { seriesGroupId: '123' }]
        }
      });
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({
        data: { accessibleInstruments: { set: [{ id: 'live-1' }, { id: 'live-2' }] } }
      });
    });

    it('should write the email template list as a composite set', async () => {
      const templates = [{ body: { en: 'Link {{url}}' }, id: 'tpl-1', name: 'One', subject: { en: 'Subject' } }];
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-01T00:00:00Z') })
      );
      await groupsService.updateById(
        '123',
        {
          activeAssignmentEmailTemplateId: 'tpl-1',
          emailTemplates: templates,
          expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
        },
        admin
      );
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({ data: { emailTemplates: { set: templates } } });
    });

    // A duplicate id makes `find()` shadow every match after the first.
    it('should reject duplicate template ids', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-01T00:00:00Z') })
      );
      await expect(
        groupsService.updateById(
          '123',
          {
            emailTemplates: [template('tpl-1', 'One'), template('tpl-1', 'Two')],
            expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
          },
          admin
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    // A dangling active id makes participants silently receive the built-in wording.
    it('should reject an active template id that resolves to nothing', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-01T00:00:00Z') })
      );
      await expect(
        groupsService.updateById(
          '123',
          {
            activeAssignmentEmailTemplateId: 'tpl-gone',
            emailTemplates: [template('tpl-1', 'One')],
            expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
          },
          admin
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should accept a null active id, which selects the built-in default', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-01T00:00:00Z') })
      );
      await groupsService.updateById(
        '123',
        {
          activeAssignmentEmailTemplateId: null,
          emailTemplates: [template('tpl-1', 'One')],
          expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
        },
        admin
      );
      expect(groupModel.update).toHaveBeenCalled();
    });

    // The stored active id has to stay resolvable when only the list is replaced.
    it('should reject a list that drops the currently active template', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({
          activeAssignmentEmailTemplateId: 'tpl-1',
          settings: {},
          updatedAt: new Date('2026-07-01T00:00:00Z')
        })
      );
      await expect(
        groupsService.updateById(
          '123',
          {
            emailTemplates: [template('tpl-2', 'Two')],
            expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
          },
          admin
        )
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    // `emailTemplates` is replaced wholesale from the client's cached copy, so a concurrent edit
    // has to be rejected rather than silently overwritten.
    it('should reject an update composed against a stale revision', async () => {
      groupModel.findFirst.mockResolvedValueOnce(
        groupRow({ settings: {}, updatedAt: new Date('2026-07-02T00:00:00Z') })
      );
      await expect(
        groupsService.updateById(
          '123',
          {
            emailTemplates: [],
            expectedUpdatedAt: new Date('2026-07-01T00:00:00Z')
          },
          admin
        )
      ).rejects.toBeInstanceOf(ConflictException);
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    // The pre-check is a separate read, so the revision has to constrain the write itself too.
    it('should carry the expected revision into the update where clause', async () => {
      const expectedUpdatedAt = new Date('2026-07-01T00:00:00Z');
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ settings: {}, updatedAt: expectedUpdatedAt }));
      await groupsService.updateById('123', { emailTemplates: [], expectedUpdatedAt }, admin);
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({ where: { updatedAt: expectedUpdatedAt } });
    });

    // The pre-check can pass and the conditional write still lose, when another writer commits
    // in between. Prisma reports that as P2025, which has to read as a conflict rather than a 500.
    it('should map a lost conditional write to a conflict', async () => {
      const expectedUpdatedAt = new Date('2026-07-01T00:00:00Z');
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ settings: {}, updatedAt: expectedUpdatedAt }));
      groupModel.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('No record was found for an update', {
          clientVersion: '6.19.3',
          code: 'P2025'
        })
      );
      await expect(
        groupsService.updateById('123', { emailTemplates: [], expectedUpdatedAt }, admin)
      ).rejects.toBeInstanceOf(ConflictException);
    });

    // Naming an instrument repository that does not exist fails with P2025 as well.
    it('should not disguise a missing related record as a conflict while the group is at the expected revision', async () => {
      const expectedUpdatedAt = new Date('2026-07-01T00:00:00Z');
      const error = new Prisma.PrismaClientKnownRequestError('Expected 1 records to be connected, found only 0.', {
        clientVersion: '6.19.3',
        code: 'P2025'
      });
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ settings: {}, updatedAt: expectedUpdatedAt }));
      groupModel.update.mockRejectedValueOnce(error);
      groupModel.exists.mockResolvedValueOnce(true);
      await expect(
        groupsService.updateById('123', { expectedUpdatedAt, instrumentRepoIds: ['repo-1'] }, admin)
      ).rejects.toBe(error);
      expect(groupModel.exists.mock.lastCall?.[0]).toMatchObject({ id: '123', updatedAt: expectedUpdatedAt });
    });

    it('should not disguise an unrelated database error as a conflict', async () => {
      const expectedUpdatedAt = new Date('2026-07-01T00:00:00Z');
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ settings: {}, updatedAt: expectedUpdatedAt }));
      groupModel.update.mockRejectedValueOnce(new Error('connection lost'));
      await expect(groupsService.updateById('123', { emailTemplates: [], expectedUpdatedAt }, admin)).rejects.toThrow(
        'connection lost'
      );
    });

    it('should leave the where clause unconstrained when no revision is supplied', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRow({ settings: {} }));
      await groupsService.updateById('123', { settings: {} }, admin);
      expect(groupModel.update.mock.lastCall?.[0].where).not.toHaveProperty('updatedAt');
    });
  });

  describe('updateById with a session instrument', () => {
    const groupRequiring = (sessionInstrumentId: null | string) => ({
      accessibleInstrumentIds: ['form-1', 'form-2'],
      instrumentRepoIds: [],
      name: 'Test Group',
      settings: { sessionInstrumentId }
    });

    beforeEach(() => {
      groupModel.update.mockResolvedValue(groupRequiring(null));
    });

    const accessibleInstruments = (...ids: string[]) => {
      instrumentModel.findMany.mockResolvedValueOnce(ids.map((id) => ({ id })));
    };

    it("should refuse an update dropping the session instrument from the group's instruments, even one not naming the setting", async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring('form-1'));
      accessibleInstruments('form-2');
      await expect(groupsService.updateById('123', { accessibleInstrumentIds: ['form-2'] }, admin)).rejects.toThrow(
        /before removing instrument 'form-1'/
      );
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    it('should refuse a session instrument the group cannot access, saying so rather than asking to remove it', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring(null));
      const update = groupsService.updateById('123', { settings: { sessionInstrumentId: 'form-3' } }, admin);
      await expect(update).rejects.toBeInstanceOf(BadRequestException);
      await expect(update).rejects.toThrow(/instrument 'form-3' is not$/);
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    it('should refuse a session instrument that is not a form, since only a form is rendered when a session starts', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring(null));
      instrumentsService.findById.mockResolvedValueOnce({ kind: 'INTERACTIVE' });
      await expect(
        groupsService.updateById('123', { settings: { sessionInstrumentId: 'form-1' } }, admin)
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(groupModel.update).not.toHaveBeenCalled();
    });

    it("should look the new session instrument up within the caller's ability and the group", async () => {
      const ability = createAppAbility([{ action: 'manage', subject: 'all' }]);
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring(null));
      instrumentsService.findById.mockResolvedValueOnce({ kind: 'FORM' });
      await groupsService.updateById('123', { settings: { sessionInstrumentId: 'form-1' } }, { ...admin, ability });
      expect(instrumentsService.findById).toHaveBeenCalledWith('form-1', { ability }, ['123']);
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({
        data: { settings: { sessionInstrumentId: 'form-1' } }
      });
    });

    it('should accept dropping the session instrument from the group once the setting is cleared in the same update', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring('form-1'));
      accessibleInstruments('form-2');
      await groupsService.updateById(
        '123',
        { accessibleInstrumentIds: ['form-2'], settings: { sessionInstrumentId: null } },
        admin
      );
      expect(groupModel.update.mock.lastCall?.[0]).toMatchObject({ data: { settings: { sessionInstrumentId: null } } });
    });

    it('should not look the session instrument up again when the update leaves it as it was', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring('form-1'));
      await groupsService.updateById('123', { settings: { sessionInstrumentId: 'form-1' } }, admin);
      expect(instrumentsService.findById).not.toHaveBeenCalled();
      expect(groupModel.update).toHaveBeenCalled();
    });

    it('should name the settings in the entry for an update that changes the session instrument', async () => {
      groupModel.findFirst.mockResolvedValueOnce(groupRequiring(null));
      instrumentsService.findById.mockResolvedValueOnce({ kind: 'FORM' });
      groupModel.update.mockResolvedValueOnce(groupRequiring('form-1'));
      await groupsService.updateById('123', { settings: { sessionInstrumentId: 'form-1' } }, admin);
      expect(auditLogger.logUpdate).toHaveBeenCalledExactlyOnceWith('GROUP', ['settings'], {
        groupId: '123',
        userId: admin.id
      });
    });
  });

  describe('findAll', () => {
    it('should return the array returned by the group model', async () => {
      groupModel.findMany.mockResolvedValueOnce([{ name: 'Test Group' }]);
      await expect(groupsService.findAll()).resolves.toMatchObject([{ name: 'Test Group' }]);
    });
  });

  describe('findById', () => {
    it('should throw a `NotFoundException` if there is no group with the provided id', async () => {
      groupModel.findFirst.mockResolvedValueOnce(null);
      await expect(groupsService.findById('123')).rejects.toBeInstanceOf(NotFoundException);
    });
    it('should return the group with the provided id if it exists', async () => {
      groupModel.findFirst.mockResolvedValueOnce({ name: 'Test Group' });
      await expect(groupsService.findById('123')).resolves.toMatchObject({ name: 'Test Group' });
    });
  });
});
