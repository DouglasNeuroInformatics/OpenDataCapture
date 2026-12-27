import type { Model } from '@douglasneuroinformatics/libnest';
import { getModelToken } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditLogger } from '../audit.logger';

describe('AuditLogger', () => {
  let auditLogger: AuditLogger;
  let auditLogModel: MockedInstance<Model<'AuditLog'>>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [AuditLogger, MockFactory.createForModelToken(getModelToken('AuditLog'))]
    }).compile();
    auditLogModel = moduleRef.get(getModelToken('AuditLog'));
    auditLogger = moduleRef.get(AuditLogger);
  });

  describe('log', () => {
    it('should connect the entry to the acting user, so the log says who did it', async () => {
      await auditLogger.log('LOGIN', 'USER', { groupId: null, userId: 'user-1' });
      expect(auditLogModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { action: 'LOGIN', entity: 'USER', user: { connect: { id: 'user-1' } } }
      });
    });

    it('should connect the entry to the group it names, so group-scoped log queries find it', async () => {
      await auditLogger.log('CREATE', 'ASSIGNMENT', { groupId: 'group-1', userId: 'user-1' });
      expect(auditLogModel.create.mock.lastCall?.[0]?.data.group).toStrictEqual({ connect: { id: 'group-1' } });
    });

    it('should connect no group when the action is not group-scoped, since connecting a null id would throw', async () => {
      await auditLogger.log('LOGIN', 'USER', { groupId: null, userId: 'user-1' });
      expect(auditLogModel.create.mock.lastCall?.[0]?.data.group).toBeUndefined();
    });

    it('should store the metadata it is given, so an entry can carry details beyond its action', async () => {
      await auditLogger.log('CREATE', 'ASSIGNMENT', {
        groupId: 'group-1',
        metadata: { mode: 'BULK' },
        userId: 'user-1'
      });
      expect(auditLogModel.create.mock.lastCall?.[0]?.data.metadata).toStrictEqual({ mode: 'BULK' });
    });

    it('should refuse at compile time a pair AUDITED_ACTIONS does not declare, so the filters cannot miss it', async () => {
      // @ts-expect-error -- nothing sends an email about a user, so the pair is not declared
      await auditLogger.log('SEND_EMAIL', 'USER', { groupId: null, userId: 'user-1' });
      expect(auditLogModel.create).toHaveBeenCalledOnce();
    });

    it('should refuse at compile time an action that one entity of a union does not declare', async () => {
      const logSignIn = (entity: 'GROUP' | 'USER') => {
        // @ts-expect-error -- only USER declares LOGIN, so an entity that may be GROUP cannot take it
        return auditLogger.log('LOGIN', entity, { groupId: null, userId: 'user-1' });
      };
      await logSignIn('USER');
      expect(auditLogModel.create).toHaveBeenCalledOnce();
    });

    it('should timestamp the entry when it is written, so the log can be ordered by time', async () => {
      const before = Date.now();
      await auditLogger.log('LOGIN', 'USER', { groupId: null, userId: 'user-1' });
      expect(auditLogModel.create.mock.lastCall?.[0]?.data.timestamp).toBeGreaterThanOrEqual(before);
    });
  });

  describe('in a transaction', () => {
    it('should write the entry on the transaction it is given, so the change is not made without it', async () => {
      const transaction = { auditLog: { create: vi.fn() } };
      await auditLogger.logUpdate('SUBJECT', ['firstName'], { groupId: null, userId: 'user-1' }, {
        transaction
      } as any);
      expect(transaction.auditLog.create.mock.lastCall?.[0]).toMatchObject({ data: { action: 'UPDATE' } });
      expect(auditLogModel.create).not.toHaveBeenCalled();
    });
  });

  describe('logUpdate', () => {
    it('should record the names of the changed fields, sorted, beside the metadata it is given', async () => {
      await auditLogger.logUpdate('USER', ['lastName', 'email'], {
        groupId: null,
        metadata: { targetUserId: 'user-2' },
        userId: 'user-1'
      });
      expect(auditLogModel.create.mock.lastCall?.[0]).toMatchObject({
        data: { action: 'UPDATE', entity: 'USER', metadata: { fields: 'email,lastName', targetUserId: 'user-2' } }
      });
    });

    it('should record nothing for an update that changed nothing, so a resubmitted form adds no entry', async () => {
      await auditLogger.logUpdate('USER', [], { groupId: null, userId: 'user-1' });
      expect(auditLogModel.create).not.toHaveBeenCalled();
    });
  });
});
