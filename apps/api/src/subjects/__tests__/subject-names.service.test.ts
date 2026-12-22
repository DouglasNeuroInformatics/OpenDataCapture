import { getModelToken } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { SubjectNamesService } from '../subject-names.service';

const WITH_SAVED_NAME = { OR: [{ firstName: { not: null } }, { lastName: { not: null } }] };

describe('SubjectNamesService', () => {
  let service: SubjectNamesService;
  let setupStateModel: MockedInstance<Model<'SetupState'>>;
  let subjectModel: MockedInstance<Model<'Subject'>>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        SubjectNamesService,
        MockFactory.createForModelToken(getModelToken('SetupState')),
        MockFactory.createForModelToken(getModelToken('Subject'))
      ]
    }).compile();
    service = moduleRef.get(SubjectNamesService);
    setupStateModel = moduleRef.get(getModelToken('SetupState'));
    subjectModel = moduleRef.get(getModelToken('Subject'));
  });

  describe('isSavingEnabled', () => {
    it.each([true, false])('should return the choice an administrator stored (%s)', async (isNameSavingEnabled) => {
      setupStateModel.findFirst.mockResolvedValueOnce({ subjectIdentificationSettings: { isNameSavingEnabled } });
      await expect(service.isSavingEnabled()).resolves.toBe(isNameSavingEnabled);
    });

    it.each([
      ['no settings', { subjectIdentificationSettings: null }],
      ['settings from before this one existed', { subjectIdentificationSettings: { isNameSavingEnabled: null } }]
    ])('should go on saving names for an instance that stored %s, so an upgrade changes nothing', async (_, stored) => {
      setupStateModel.findFirst.mockResolvedValueOnce(stored);
      await expect(service.isSavingEnabled()).resolves.toBe(true);
    });
  });

  describe('countSubjectsWithName', () => {
    it('should count a subject with either name, in any group and however identified', async () => {
      subjectModel.count.mockResolvedValueOnce(3);
      await expect(service.countSubjectsWithName()).resolves.toBe(3);
      expect(subjectModel.count).toHaveBeenCalledWith({ where: WITH_SAVED_NAME });
    });
  });

  describe('deleteNames', () => {
    it('should remove both names and nothing else from every subject with one, in any group', async () => {
      await service.deleteNames();
      expect(subjectModel.updateMany).toHaveBeenCalledWith({
        data: { firstName: { unset: true }, lastName: { unset: true } },
        where: { AND: [WITH_SAVED_NAME, {}] }
      });
    });

    it('should leave the names of subjects outside the given filter', async () => {
      await service.deleteNames({ id: { in: ['subject-1'] } });
      expect(subjectModel.updateMany.mock.lastCall?.[0].where.AND).toContainEqual({ id: { in: ['subject-1'] } });
    });
  });
});
