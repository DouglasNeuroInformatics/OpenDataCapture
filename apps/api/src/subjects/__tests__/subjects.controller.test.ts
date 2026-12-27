import type { ParseSchemaPipe, RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { NotFoundException } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import type { $UpdateSubjectIdentificationSettingsData } from '@opendatacapture/schemas/subject-identification';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { createAppAbility } from '@/auth/ability.utils';

import { SubjectIdentificationService } from '../subject-identification.service';
import { SubjectNamesService } from '../subject-names.service';
import { SubjectsController } from '../subjects.controller';
import { SubjectsService } from '../subjects.service';

const ability = createAppAbility([{ action: 'manage', subject: 'Subject' }]);

const currentUser = { ability, id: 'user-1' } as RequestUser;

/** The pipe the `deleteById` handler applies to its `:id` route parameter. */
function getDeleteIdPipe(): ParseSchemaPipe<string> {
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, SubjectsController, 'deleteById') as {
    [key: string]: { data?: string; pipes: ParseSchemaPipe<string>[] };
  };
  return Object.values(args).find(({ data }) => data === 'id')!.pipes[0]!;
}

describe('SubjectsController', () => {
  let subjectsController: SubjectsController;
  let subjectIdentificationService: MockedInstance<SubjectIdentificationService>;
  let subjectNamesService: MockedInstance<SubjectNamesService>;
  let subjectsService: MockedInstance<SubjectsService>;
  let auditLogger: MockedInstance<AuditLogger>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SubjectsController],
      providers: [
        MockFactory.createForService(SubjectIdentificationService),
        MockFactory.createForService(SubjectNamesService),
        MockFactory.createForService(SubjectsService),
        MockFactory.createForService(AuditLogger)
      ]
    }).compile();
    subjectsController = moduleRef.get(SubjectsController);
    subjectIdentificationService = moduleRef.get(SubjectIdentificationService);
    subjectNamesService = moduleRef.get(SubjectNamesService);
    subjectsService = moduleRef.get(SubjectsService);
    auditLogger = moduleRef.get(AuditLogger);
    subjectsService.deleteById.mockResolvedValue({ deletedRecordCount: 0 });
  });

  it('should count the subjects of each identification method', async () => {
    const counts = { CUSTOM_FIELDS: 1, CUSTOM_ID: 2, PERSONAL_INFO: 3 };
    subjectsService.countByIdentificationMethod.mockResolvedValueOnce(counts);
    await expect(subjectsController.countByIdentificationMethod()).resolves.toBe(counts);
  });

  it('should return the subject identification settings', async () => {
    const settings = {
      customFields: null,
      isCustomFieldsLocked: false,
      isNameSavingEnabled: false,
      offeredMethods: ['CUSTOM_ID' as const]
    };
    subjectIdentificationService.getSettings.mockResolvedValueOnce(settings);
    await expect(subjectsController.getIdentificationSettings()).resolves.toBe(settings);
  });

  it('should summarize how many subjects have a name saved', async () => {
    subjectNamesService.countSubjectsWithName.mockResolvedValueOnce(12);
    await expect(subjectsController.getSavedNamesSummary()).resolves.toStrictEqual({ subjectCount: 12 });
  });

  it('should update the subject identification settings on behalf of the caller, whom a deletion is recorded under', async () => {
    const settings = {
      customFields: null,
      isCustomFieldsLocked: false,
      isNameSavingEnabled: false,
      offeredMethods: ['CUSTOM_ID' as const]
    };
    subjectIdentificationService.updateSettings.mockResolvedValueOnce(settings);
    const update = {
      customFields: null,
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID' as const]
    } satisfies $UpdateSubjectIdentificationSettingsData;
    await expect(subjectsController.updateIdentificationSettings(update, currentUser)).resolves.toBe(settings);
    expect(subjectIdentificationService.updateSettings).toHaveBeenCalledWith(update, currentUser);
  });

  it('should delete a subject within what the caller may delete, forcing when asked', async () => {
    await subjectsController.deleteById('subject-1', true, currentUser);

    expect(subjectsService.deleteById).toHaveBeenCalledWith('subject-1', { ability, force: true });
  });

  it('should answer a delete with success alone, keeping the count of deleted records for the log', async () => {
    subjectsService.deleteById.mockResolvedValue({ deletedRecordCount: 3 });

    await expect(subjectsController.deleteById('subject-1', true, currentUser)).resolves.toStrictEqual({
      success: true
    });
  });

  it('should leave force unset when the query omits it, so a subject with records is not deleted by default', async () => {
    await subjectsController.deleteById('subject-1', undefined, currentUser);

    expect(subjectsService.deleteById).toHaveBeenCalledWith('subject-1', { ability, force: undefined });
  });

  it('should record a forced delete once, with the number of records it removed, rather than once per record', async () => {
    subjectsService.deleteById.mockResolvedValue({ deletedRecordCount: 3 });

    await subjectsController.deleteById('subject-1', true, currentUser);

    expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('DELETE', 'SUBJECT', {
      groupId: null,
      metadata: { force: 'true', recordCount: '3', subjectId: 'subject-1' },
      userId: currentUser.id
    });
  });

  it('should record an unforced delete as unforced', async () => {
    await subjectsController.deleteById('subject-1', undefined, currentUser);

    expect(auditLogger.log.mock.lastCall?.[2].metadata).toEqual({
      force: 'false',
      recordCount: '0',
      subjectId: 'subject-1'
    });
  });

  it('should record no delete that the service refused', async () => {
    subjectsService.deleteById.mockRejectedValue(new NotFoundException());

    await expect(subjectsController.deleteById('subject-1', true, currentUser)).rejects.toThrow(NotFoundException);
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('should list the subjects of the requested group within what the caller may read', async () => {
    const subjects = [{ id: 'subject-1' }];
    subjectsService.find.mockResolvedValue(subjects);

    await expect(subjectsController.find(ability, 'group-1', true)).resolves.toBe(subjects);
    expect(subjectsService.find).toHaveBeenCalledWith({ groupId: 'group-1', hasRecord: true }, { ability });
  });

  it('should find a subject by id within what the caller may read', async () => {
    subjectsService.findById.mockResolvedValue({ id: 'subject-1' });

    await expect(subjectsController.findById('subject-1', ability)).resolves.toEqual({ id: 'subject-1' });
    expect(subjectsService.findById).toHaveBeenCalledWith('subject-1', { ability });
  });

  it('should list the custom ids of a group within what the caller may read', async () => {
    subjectsService.findCustomIds.mockResolvedValue(['custom-1']);

    await expect(subjectsController.findCustomIds('group-1', ability)).resolves.toEqual(['custom-1']);
    expect(subjectsService.findCustomIds).toHaveBeenCalledWith('group-1', { ability });
  });

  it('should list the custom ids scoped to the default group within what the caller may read', async () => {
    subjectsService.findDefaultGroupCustomIds.mockResolvedValue(['custom-1']);

    await expect(subjectsController.findDefaultGroupCustomIds(ability)).resolves.toEqual(['custom-1']);
    expect(subjectsService.findDefaultGroupCustomIds).toHaveBeenCalledWith({ ability });
  });

  // Subject ids are hashes of demographic data or custom ids that may contain reserved characters, so
  // clients encode them into the path.
  it('should decode a percent-encoded subject id before deleting it', async () => {
    await expect(getDeleteIdPipe().transform('custom%2Fid%201')).resolves.toBe('custom/id 1');
  });
});
