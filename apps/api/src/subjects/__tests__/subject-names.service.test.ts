import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SubjectNamesService } from '../subject-names.service';

const WITH_SAVED_NAME = { OR: [{ firstName: { not: null } }, { lastName: { not: null } }] };

const createClient = () => ({
  setupState: { findFirst: vi.fn(), updateMany: vi.fn() },
  subject: { count: vi.fn(), updateMany: vi.fn() }
});

describe('SubjectNamesService', () => {
  let prismaClient: ReturnType<typeof createClient>;
  let service: SubjectNamesService;
  let transaction: ReturnType<typeof createClient>;

  beforeEach(async () => {
    prismaClient = createClient();
    transaction = createClient();
    const moduleRef = await Test.createTestingModule({
      providers: [SubjectNamesService, { provide: PRISMA_CLIENT_TOKEN, useValue: prismaClient }]
    }).compile();
    service = moduleRef.get(SubjectNamesService);
  });

  describe('isSavingEnabled', () => {
    it.each([true, false])('should return the choice an administrator stored (%s)', async (isNameSavingEnabled) => {
      prismaClient.setupState.findFirst.mockResolvedValueOnce({
        subjectIdentificationSettings: { isNameSavingEnabled }
      });
      await expect(service.isSavingEnabled()).resolves.toBe(isNameSavingEnabled);
    });

    it.each([
      ['no settings', { subjectIdentificationSettings: null }],
      ['settings from before this one existed', { subjectIdentificationSettings: { isNameSavingEnabled: null } }]
    ])('should go on saving names for an instance that stored %s, so an upgrade changes nothing', async (_, stored) => {
      prismaClient.setupState.findFirst.mockResolvedValueOnce(stored);
      await expect(service.isSavingEnabled()).resolves.toBe(true);
    });
  });

  describe('before setup is complete', () => {
    // The demo is seeded before setup stores its document, and a session may be started meanwhile.
    it('should save no names, as the new instance will not', async () => {
      prismaClient.setupState.findFirst.mockResolvedValueOnce(null);
      await expect(service.isSavingEnabled()).resolves.toBe(false);
    });
  });

  describe('isSavingEnabledForWrite', () => {
    // MongoDB lets both of two transactions commit when one only read what the other wrote.
    it('should write the setup document before reading it, so a transaction turning saving off conflicts', async () => {
      transaction.setupState.findFirst.mockResolvedValueOnce({
        subjectIdentificationSettings: { isNameSavingEnabled: false }
      });
      await expect(service.isSavingEnabledForWrite(transaction as any)).resolves.toBe(false);
      expect(transaction.setupState.updateMany).toHaveBeenCalledBefore(transaction.setupState.findFirst);
      expect(prismaClient.setupState.findFirst).not.toHaveBeenCalled();
    });

    it('should write a different value each time, since rewriting the same one is not a write to MongoDB', async () => {
      await service.isSavingEnabledForWrite(transaction as any);
      await service.isSavingEnabledForWrite(transaction as any);
      const [first, second] = transaction.setupState.updateMany.mock.calls.map(
        ([{ data }]) => data.latestSubjectNameWriteId
      );
      expect(first).not.toBe(second);
    });
  });

  describe('countSubjectsWithName', () => {
    it('should count a subject with either name, in any group and however identified', async () => {
      prismaClient.subject.count.mockResolvedValueOnce(3);
      await expect(service.countSubjectsWithName()).resolves.toBe(3);
      expect(prismaClient.subject.count).toHaveBeenCalledWith({ where: WITH_SAVED_NAME });
    });
  });

  describe('deleteAllNames', () => {
    it('should remove both names and nothing else from every subject with one, within the transaction', async () => {
      transaction.subject.updateMany.mockResolvedValueOnce({ count: 4 });
      await expect(service.deleteAllNames(transaction as any)).resolves.toStrictEqual({ subjectCount: 4 });
      expect(transaction.subject.updateMany).toHaveBeenCalledWith({
        data: { firstName: { unset: true }, lastName: { unset: true } },
        where: WITH_SAVED_NAME
      });
    });
  });
});
