import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import { ConfigService, LoggingService, PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { RemoteAssignment } from '@opendatacapture/schemas/assignment';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { AssignmentsService } from '@/assignments/assignments.service';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SessionsService } from '@/sessions/sessions.service';
import { SetupService } from '@/setup/setup.service';

import { GatewayService } from '../gateway.service';
import { GatewaySynchronizer } from '../gateway.synchronizer';

vi.mock('@douglasneuroinformatics/libcrypto', () => ({
  HybridCrypto: {
    decrypt: vi.fn(),
    deserializePrivateKey: vi.fn()
  }
}));

const CURRENT_EDITION_ID = 'instrument-edition-1';
const PRIVATE_KEY = new Uint8Array([1, 2, 3]);

const transaction = {};

/** Undoes nothing when it fails: that is the database's part, which the integration suite covers. */
const $transaction = vi.fn((run: (client: typeof transaction) => Promise<unknown>) => run(transaction));

const prismaClientProvider = { provide: PRISMA_CLIENT_TOKEN, useValue: { $transaction } };

describe('GatewaySynchronizer', () => {
  let gatewaySynchronizer: GatewaySynchronizer;
  let assignmentsService: MockedInstance<AssignmentsService>;
  let gatewayService: MockedInstance<GatewayService>;
  let instrumentsService: MockedInstance<InstrumentsService>;
  let instrumentRecordsService: MockedInstance<InstrumentRecordsService>;
  let loggingService: MockedInstance<LoggingService>;
  let sessionsService: MockedInstance<SessionsService>;
  let setupService: MockedInstance<SetupService>;

  const createAssignment = (id: string, groupId: null | string = null) => ({
    groupId,
    id,
    instrumentId: CURRENT_EDITION_ID,
    subjectId: 'subject-1'
  });

  const createRemoteAssignment = (id: string): RemoteAssignment => {
    return {
      completedAt: new Date(),
      encryptedData: 'encrypted-data',
      groupId: null,
      id,
      status: 'COMPLETE',
      symmetricKey: 'symmetric-key'
    } as RemoteAssignment;
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        GatewaySynchronizer,
        prismaClientProvider,
        MockFactory.createForService(AssignmentsService),
        MockFactory.createForService(ConfigService),
        MockFactory.createForService(GatewayService),
        MockFactory.createForService(InstrumentsService),
        MockFactory.createForService(InstrumentRecordsService),
        MockFactory.createForService(LoggingService),
        MockFactory.createForService(SessionsService),
        MockFactory.createForService(SetupService)
      ]
    }).compile();
    gatewaySynchronizer = moduleRef.get(GatewaySynchronizer);
    assignmentsService = moduleRef.get(AssignmentsService);
    gatewayService = moduleRef.get(GatewayService);
    instrumentsService = moduleRef.get(InstrumentsService);
    instrumentRecordsService = moduleRef.get(InstrumentRecordsService);
    loggingService = moduleRef.get(LoggingService);
    sessionsService = moduleRef.get(SessionsService);
    setupService = moduleRef.get(SetupService);

    setupService.getState.mockResolvedValue({ isSetup: true });
    assignmentsService.findOutstandingIds.mockImplementation((ids: string[]) => Promise.resolve(ids));
    assignmentsService.findById.mockImplementation((id: string) => Promise.resolve(createAssignment(id)));
    assignmentsService.findPrivateKeyById.mockResolvedValue(PRIVATE_KEY);
    instrumentsService.findById.mockResolvedValue({
      id: CURRENT_EDITION_ID,
      internal: { edition: 1, name: 'HAPPINESS_QUESTIONNAIRE' },
      kind: 'FORM'
    });
    sessionsService.create.mockResolvedValue({ id: 'session-1' });
    vi.mocked(HybridCrypto).decrypt.mockResolvedValue(JSON.stringify({ score: 1 }));
  });

  describe('sync', () => {
    it('should create a record against the assignment instrument when it passes validation', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      instrumentRecordsService.create.mockResolvedValue({ id: 'record-1' });

      await gatewaySynchronizer.sync();

      expect(instrumentRecordsService.create).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ instrumentId: CURRENT_EDITION_ID }),
        { transaction }
      );
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledWith('assignment-1');
    });

    it('should record when the subject completed the assignment, as the gateway reports it', async () => {
      const remoteAssignment = createRemoteAssignment('assignment-1');
      gatewayService.fetchRemoteAssignments.mockResolvedValue([remoteAssignment]);
      instrumentRecordsService.create.mockResolvedValue({ id: 'record-1' });

      await gatewaySynchronizer.sync();

      expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
        'assignment-1',
        {
          completedAt: remoteAssignment.completedAt,
          recordsDate: remoteAssignment.completedAt,
          status: 'COMPLETE'
        },
        { transaction }
      );
    });

    it('should store the session, the record and the status in one transaction, so that none is stored without the others', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);

      await gatewaySynchronizer.sync();

      expect(sessionsService.create.mock.lastCall?.[1]).toHaveProperty('transaction', transaction);
      expect(instrumentRecordsService.create.mock.lastCall?.[1]).toHaveProperty('transaction', transaction);
      expect(assignmentsService.updateStatusById.mock.lastCall?.[2]).toHaveProperty('transaction', transaction);
    });

    it('should delete the copy on the gateway only once the status is recorded, since until then it is the only one', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);

      await gatewaySynchronizer.sync();

      expect(assignmentsService.updateStatusById).toHaveBeenCalledBefore(gatewayService.deleteRemoteAssignment);
    });

    it('should keep the copy on the gateway when the status cannot be recorded, so the next pass tries again', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      assignmentsService.updateStatusById.mockRejectedValue(new Error('Unreachable'));

      await gatewaySynchronizer.sync();

      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should keep the copy on the gateway when the transaction fails to commit, which leaves nothing stored here', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      $transaction.mockImplementationOnce(async (run) => {
        await run(transaction);
        throw new Error('Failed to commit');
      });

      await gatewaySynchronizer.sync();

      expect(assignmentsService.updateStatusById).toHaveBeenCalledOnce();
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
    });

    it('should only log that the gateway did not confirm the deletion, since it may have deleted its copy', async () => {
      const cause = new Error('socket hang up');
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      gatewayService.deleteRemoteAssignment.mockRejectedValue(cause);

      await gatewaySynchronizer.sync();

      expect(loggingService.error.mock.calls).toEqual([
        [new Error('Failed to delete remote assignment with ID: assignment-1', { cause })]
      ]);
    });

    it('should decrypt with the private key read for that assignment alone', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      instrumentRecordsService.create.mockResolvedValue({ id: 'record-1' });

      await gatewaySynchronizer.sync();

      expect(assignmentsService.findPrivateKeyById).toHaveBeenCalledExactlyOnceWith('assignment-1');
      expect(vi.mocked(HybridCrypto).deserializePrivateKey.mock.calls).toEqual([[PRIVATE_KEY]]);
    });

    it('should not delete the remote assignment when the data fails validation', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      instrumentRecordsService.create.mockRejectedValue(new UnprocessableEntityException('Failed validation'));

      await gatewaySynchronizer.sync();

      expect(instrumentRecordsService.create).toHaveBeenCalledOnce();
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
      expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
    });

    it('should create the session without creating the subject, and leave the assignment pending if it was deleted', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      sessionsService.create.mockRejectedValue(new NotFoundException('subject deleted'));

      await gatewaySynchronizer.sync();

      expect(sessionsService.create).toHaveBeenCalledWith(expect.anything(), {
        requireExistingSubjects: true,
        transaction
      });
      expect(instrumentRecordsService.create).not.toHaveBeenCalled();
      expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
    });

    it('should continue synchronizing subsequent assignments after one fails', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        createRemoteAssignment('assignment-1'),
        createRemoteAssignment('assignment-2')
      ]);
      instrumentRecordsService.create
        .mockRejectedValueOnce(new Error('Unexpected'))
        .mockResolvedValueOnce({ id: 'record-2' });

      await gatewaySynchronizer.sync();

      expect(instrumentRecordsService.create).toHaveBeenCalledTimes(2);
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledExactlyOnceWith('assignment-2');
      expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
        'assignment-2',
        expect.objectContaining({ status: 'COMPLETE' }),
        { transaction }
      );
    });
  });

  describe('remote assignments that are not outstanding here', () => {
    beforeEach(() => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        createRemoteAssignment('stale-1'),
        createRemoteAssignment('assignment-1')
      ]);
      assignmentsService.findOutstandingIds.mockResolvedValue(['assignment-1']);
      instrumentRecordsService.create.mockResolvedValue({ id: 'record-1' });
    });

    it('should look up every fetched assignment in one query', async () => {
      await gatewaySynchronizer.sync();
      expect(assignmentsService.findOutstandingIds).toHaveBeenCalledExactlyOnceWith(['stale-1', 'assignment-1']);
    });

    // Its answers were imported before, discarded by a cancellation, or lost their key with the row.
    it('should delete one from the gateway without importing it or changing its status', async () => {
      await gatewaySynchronizer.sync();
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledWith('stale-1');
      expect(assignmentsService.findById).not.toHaveBeenCalledWith('stale-1');
      expect(assignmentsService.updateStatusById.mock.calls.map(([id]) => id)).toEqual(['assignment-1']);
    });

    it('should delete one the subject has yet to complete, whose answers would never be imported', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('stale-1'), status: 'OUTSTANDING' }
      ]);
      await gatewaySynchronizer.sync();
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledExactlyOnceWith('stale-1');
    });

    it('should synchronize a remote assignment that is outstanding here as before', async () => {
      await gatewaySynchronizer.sync();
      expect(instrumentRecordsService.create).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ assignmentId: 'assignment-1' }),
        { transaction }
      );
      expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
        'assignment-1',
        expect.objectContaining({ status: 'COMPLETE' }),
        { transaction }
      );
    });

    it('should still synchronize the other assignments when one cannot be deleted, so it is retried next pass', async () => {
      const cause = new Error('Unreachable');
      gatewayService.deleteRemoteAssignment.mockRejectedValueOnce(cause);
      await gatewaySynchronizer.sync();
      expect(loggingService.error).toHaveBeenCalledWith(
        new Error('Failed to delete remote assignment with ID: stale-1', { cause })
      );
      expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
        'assignment-1',
        expect.objectContaining({ status: 'COMPLETE' }),
        { transaction }
      );
    });
  });

  describe('pass preconditions', () => {
    it('should not contact the gateway before the app is set up', async () => {
      setupService.getState.mockResolvedValue({ isSetup: false });
      await gatewaySynchronizer.sync();
      expect(gatewayService.updateRemoteSetupState).not.toHaveBeenCalled();
      expect(gatewayService.fetchRemoteAssignments).not.toHaveBeenCalled();
    });

    it('should push the active languages to the gateway on every pass', async () => {
      setupService.getState.mockResolvedValue({ activeLanguages: ['en', 'fr'], isSetup: true });
      gatewayService.fetchRemoteAssignments.mockResolvedValue([]);
      await gatewaySynchronizer.sync();
      expect(gatewayService.updateRemoteSetupState).toHaveBeenCalledWith({ activeLanguages: ['en', 'fr'] });
    });

    it('should still synchronize assignments when the setup state cannot be pushed, since the two are independent', async () => {
      const cause = new Error('Unreachable');
      gatewayService.updateRemoteSetupState.mockRejectedValue(cause);
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), status: 'CANCELED' }
      ]);
      await gatewaySynchronizer.sync();
      expect(loggingService.error).toHaveBeenCalledWith(new Error('Failed to Update Remote Setup State', { cause }));
      expect(assignmentsService.updateStatusById).toHaveBeenCalledWith(
        'assignment-1',
        expect.objectContaining({ status: 'CANCELED' }),
        { transaction }
      );
    });

    it('should log and end the pass when the remote assignments cannot be fetched', async () => {
      const cause = new Error('Unreachable');
      gatewayService.fetchRemoteAssignments.mockRejectedValue(cause);
      await expect(gatewaySynchronizer.sync()).resolves.toBeUndefined();
      expect(loggingService.error).toHaveBeenCalledWith(new Error('Failed to Fetch Remote Assignments', { cause }));
    });
  });

  describe('assignment status', () => {
    it('should leave an outstanding assignment untouched, since the subject has yet to complete it', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), status: 'OUTSTANDING' }
      ]);
      await gatewaySynchronizer.sync();
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
      expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
    });

    it('should delete a canceled assignment from the gateway and record its status locally', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), status: 'CANCELED' }
      ]);
      await gatewaySynchronizer.sync();
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledWith('assignment-1');
      expect(assignmentsService.updateStatusById).toHaveBeenCalledWith(
        'assignment-1',
        expect.objectContaining({ status: 'CANCELED' }),
        { transaction }
      );
      expect(sessionsService.create).not.toHaveBeenCalled();
    });
  });

  describe('expired assignment', () => {
    beforeEach(() => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), completedAt: null, encryptedData: null, status: 'EXPIRED' }
      ]);
    });

    it('should delete one nobody answered from the gateway and record that it expired', async () => {
      await gatewaySynchronizer.sync();
      expect(sessionsService.create).not.toHaveBeenCalled();
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledExactlyOnceWith('assignment-1');
      expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
        'assignment-1',
        { completedAt: null, recordsDate: null, status: 'EXPIRED' },
        { transaction }
      );
    });

    it('should record that one nobody answered expired even if deleting it fails, since the gateway may no longer list it', async () => {
      gatewayService.deleteRemoteAssignment.mockRejectedValue(new Error('socket hang up'));
      await gatewaySynchronizer.sync();
      expect(assignmentsService.updateStatusById).toHaveBeenCalledWith(
        'assignment-1',
        expect.objectContaining({ status: 'EXPIRED' }),
        { transaction }
      );
    });
  });

  describe('incomplete submission', () => {
    it('should not mark a completed assignment without data as complete, so it is retried', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), encryptedData: null }
      ]);
      await gatewaySynchronizer.sync();
      expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
      expect(loggingService.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to synchronize remote assignment with ID: assignment-1' })
      );
    });

    it.each([
      ['completedAt', 'completed'],
      ['symmetricKey', 'submitted']
    ])(
      'should not mark a completed assignment without its %s as complete, so it is retried and the log names the field',
      async (field, description) => {
        gatewayService.fetchRemoteAssignments.mockResolvedValue([
          { ...createRemoteAssignment('assignment-1'), [field]: null }
        ]);
        await gatewaySynchronizer.sync();
        expect(sessionsService.create).not.toHaveBeenCalled();
        expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
        expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
        expect(loggingService.error).toHaveBeenCalledWith(
          new Error('Failed to synchronize remote assignment with ID: assignment-1', {
            cause: new Error(`Field '${field}' is null for ${description} remote assignment with id 'assignment-1'`)
          })
        );
      }
    );
  });

  describe('decryption failure', () => {
    beforeEach(() => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      vi.mocked(HybridCrypto).decrypt.mockRejectedValue(new Error('Bad key'));
    });

    it('should log which instrument failed to decrypt', async () => {
      await gatewaySynchronizer.sync();
      expect(loggingService.error).toHaveBeenCalledWith({
        instrumentId: CURRENT_EDITION_ID,
        message: 'Failed to decrypt data'
      });
    });

    it('should keep the remote assignment, so the submission is retried', async () => {
      await gatewaySynchronizer.sync();
      expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
      expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
    });
  });

  describe('series submission', () => {
    const SERIES_ID = 'series-1';

    beforeEach(() => {
      instrumentsService.findById.mockResolvedValue({
        content: [
          { edition: 1, name: 'ITEM_A' },
          { edition: 2, name: 'ITEM_B' }
        ],
        id: SERIES_ID,
        kind: 'SERIES'
      });
      instrumentsService.generateScalarInstrumentId.mockImplementation(
        ({ internal }: { internal: { edition: number; name: string } }) => `${internal.name}-${internal.edition}`
      );
      instrumentRecordsService.create
        .mockResolvedValueOnce({ id: 'record-1' })
        .mockResolvedValueOnce({ id: 'record-2' });
    });

    const submit = (encryptedData: string, symmetricKey: string, overrides?: Partial<RemoteAssignment>) => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), encryptedData, symmetricKey, ...overrides }
      ]);
      return gatewaySynchronizer.sync();
    };

    describe('of a link that expired before the series was finished', () => {
      const createdAt = new Date('2026-01-01T00:00:00Z');
      const lastSubmittedAt = new Date('2026-01-15T10:00:00Z');
      const expired = { completedAt: null, createdAt, lastSubmittedAt, status: 'EXPIRED' } as const;

      it('should import the items submitted, dated when the last one was, and record that it expired', async () => {
        await submit('$first', '$key1', expired);
        expect(sessionsService.create.mock.lastCall?.[0]).toMatchObject({ date: lastSubmittedAt });
        expect(instrumentRecordsService.create.mock.calls.map(([record]) => record)).toMatchObject([
          { date: lastSubmittedAt, instrumentId: 'ITEM_A-1' }
        ]);
        expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledExactlyOnceWith('assignment-1');
        expect(assignmentsService.updateStatusById).toHaveBeenCalledExactlyOnceWith(
          'assignment-1',
          { completedAt: null, recordsDate: lastSubmittedAt, status: 'EXPIRED' },
          { transaction }
        );
      });

      it('should date items submitted before the gateway recorded when by the day the link was created', async () => {
        await submit('$first', '$key1', { ...expired, lastSubmittedAt: null });
        expect(instrumentRecordsService.create.mock.lastCall?.[0]).toMatchObject({ date: createdAt });
        // Set all the same, since it is what tells that the expired assignment has records.
        expect(assignmentsService.updateStatusById.mock.lastCall?.[1]).toMatchObject({ recordsDate: createdAt });
      });

      it('should keep the copy on the gateway when the import fails, so the next pass tries again', async () => {
        instrumentRecordsService.create.mockReset();
        instrumentRecordsService.create.mockRejectedValueOnce(new Error('Invalid'));
        await submit('$first', '$key1', expired);
        expect(gatewayService.deleteRemoteAssignment).not.toHaveBeenCalled();
        expect(assignmentsService.updateStatusById).not.toHaveBeenCalled();
      });
    });

    it('should create one record per submitted item against that item and attribute it to the series', async () => {
      await submit('$first$second', '$key1$key2');
      expect(instrumentRecordsService.create.mock.calls.map(([record]) => record)).toMatchObject([
        { instrumentId: 'ITEM_A-1', seriesInstrumentId: SERIES_ID },
        { instrumentId: 'ITEM_B-2', seriesInstrumentId: SERIES_ID }
      ]);
    });

    it('should link every record of the series to the assignment it was submitted for', async () => {
      await submit('$first$second', '$key1$key2');
      expect(instrumentRecordsService.create.mock.calls.map(([record]) => record.assignmentId)).toEqual([
        'assignment-1',
        'assignment-1'
      ]);
    });

    it('should accept a series that ended early, with fewer items than the series has', async () => {
      await submit('$first', '$key1');
      expect(instrumentRecordsService.create).toHaveBeenCalledOnce();
      expect(gatewayService.deleteRemoteAssignment).toHaveBeenCalledWith('assignment-1');
    });

    it('should create no session for a submission not shaped as a series', async () => {
      await submit('ciphertext', 'key');
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should create no session when the number of ciphertexts and keys differ', async () => {
      await submit('$first$second', '$key1');
      expect(sessionsService.create).not.toHaveBeenCalled();
    });
  });

  describe('malformed submission', () => {
    it('should create no session for a submission shaped for another kind of instrument', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), encryptedData: '$ciphertext', symmetricKey: '$key' }
      ]);
      await gatewaySynchronizer.sync();
      expect(sessionsService.create).not.toHaveBeenCalled();
    });

    it('should create no session for a series submission with more items than the series has', async () => {
      instrumentsService.findById.mockResolvedValue({
        content: [{ edition: 1, name: 'ITEM_A' }],
        id: CURRENT_EDITION_ID,
        kind: 'SERIES'
      });
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), encryptedData: '$first$second', symmetricKey: '$key1$key2' }
      ]);
      await gatewaySynchronizer.sync();
      expect(sessionsService.create).not.toHaveBeenCalled();
    });
  });

  describe('group', () => {
    beforeEach(() => {
      assignmentsService.findById.mockResolvedValue(createAssignment('assignment-1', 'group-stored'));
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), groupId: 'group-other' }
      ]);
      instrumentRecordsService.create.mockResolvedValue({ id: 'record-1' });
    });

    it("should file the session under the stored assignment's group, since creating it enrols the subject there", async () => {
      await gatewaySynchronizer.sync();
      expect(sessionsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: 'group-stored' }),
        expect.anything()
      );
    });

    it('should log an error when the gateway reports another group, since only an altered row can', async () => {
      await gatewaySynchronizer.sync();
      expect(loggingService.error).toHaveBeenCalledWith(expect.stringContaining('group-other'));
    });
  });

  // These read what the real logger writes, since what it leaves out of an error cannot be seen from the call.
  describe('logging', () => {
    let stderr: MockInstance<typeof process.stderr.write>;

    const loggedErrors = () => stderr.mock.calls.join('\n');

    beforeEach(() => {
      const logger = new LoggingService(gatewaySynchronizer);
      loggingService.error.mockImplementation((message: unknown) => logger.error(message));
      stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    });

    afterEach(() => {
      stderr.mockRestore();
    });

    it('should log why an assignment was not imported', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), completedAt: null }
      ]);

      await gatewaySynchronizer.sync();

      expect(loggedErrors()).toContain('Failed to synchronize remote assignment with ID: assignment-1');
      expect(loggedErrors()).toContain("Field 'completedAt' is null");
    });

    it('should not log the key that authenticates the API to the gateway when a request fails', async () => {
      const config = { headers: new AxiosHeaders({ Authorization: 'Bearer GATEWAY-KEY' }) };
      gatewayService.fetchRemoteAssignments.mockRejectedValue(new AxiosError('Unreachable', 'ECONNREFUSED', config));

      await gatewaySynchronizer.sync();

      expect(loggedErrors()).toContain('Unreachable');
      expect(loggedErrors()).not.toContain('GATEWAY-KEY');
    });

    it('should not log a submission that fails validation, since a process log has none of the access control a record has', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      vi.mocked(HybridCrypto).decrypt.mockResolvedValue(JSON.stringify({ answer: 'PATIENT-ANSWER' }));
      instrumentRecordsService.create.mockRejectedValue(new UnprocessableEntityException('Failed validation'));

      await gatewaySynchronizer.sync();

      expect(loggingService.error).toHaveBeenCalled();
      expect(loggedErrors()).not.toContain('PATIENT-ANSWER');
    });

    it('should not log decrypted text that is not valid JSON, which a syntax error quotes', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([createRemoteAssignment('assignment-1')]);
      vi.mocked(HybridCrypto).decrypt.mockResolvedValue('PATIENT-ANSWER');

      await gatewaySynchronizer.sync();

      expect(loggingService.error).toHaveBeenCalled();
      expect(loggedErrors()).not.toContain('PATIENT-ANSWER');
    });

    it('should not log the stored ciphertext and key of a malformed assignment, only its id', async () => {
      gatewayService.fetchRemoteAssignments.mockResolvedValue([
        { ...createRemoteAssignment('assignment-1'), encryptedData: '$ciphertext', symmetricKey: '$encapsulated-key' }
      ]);

      await gatewaySynchronizer.sync();

      expect(loggedErrors()).toContain('assignment-1');
      expect(loggedErrors()).not.toContain('encapsulated-key');
    });
  });

  describe('synchronization loop', () => {
    const FIVE_MINUTES = 300_000;
    const REFRESH_INTERVAL = 100;
    const SYNC_DURATION = 500;

    let concurrentSyncs: number;
    let maxConcurrentSyncs: number;
    let sync: MockInstance<GatewaySynchronizer['sync']>;

    beforeEach(async () => {
      vi.useFakeTimers();
      const moduleRef = await Test.createTestingModule({
        providers: [
          GatewaySynchronizer,
          prismaClientProvider,
          MockFactory.createForService(AssignmentsService),
          { provide: ConfigService, useValue: { get: () => REFRESH_INTERVAL } },
          MockFactory.createForService(GatewayService),
          MockFactory.createForService(InstrumentsService),
          MockFactory.createForService(InstrumentRecordsService),
          MockFactory.createForService(LoggingService),
          MockFactory.createForService(SessionsService),
          MockFactory.createForService(SetupService)
        ]
      }).compile();
      gatewaySynchronizer = moduleRef.get(GatewaySynchronizer);
      loggingService = moduleRef.get(LoggingService);

      concurrentSyncs = 0;
      maxConcurrentSyncs = 0;
      sync = vi.spyOn(gatewaySynchronizer, 'sync').mockImplementation(async () => {
        concurrentSyncs++;
        maxConcurrentSyncs = Math.max(maxConcurrentSyncs, concurrentSyncs);
        await new Promise((resolve) => {
          setTimeout(resolve, SYNC_DURATION);
        });
        concurrentSyncs--;
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should never run two synchronizations at once, so a slow pass cannot accumulate overlapping passes', async () => {
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL * 50);

      expect(maxConcurrentSyncs).toBe(1);
      expect(sync.mock.calls.length).toBeGreaterThan(1);
    });

    it('should wait the refresh interval after a pass finishes before starting the next one', async () => {
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL + SYNC_DURATION);
      expect(sync).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL);
      expect(sync).toHaveBeenCalledTimes(2);
    });

    it('should keep synchronizing after a pass throws, so one failure does not end the loop', async () => {
      sync.mockRejectedValueOnce(new Error('Unexpected'));
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL * 20);

      expect(sync.mock.calls.length).toBeGreaterThan(1);
      expect(maxConcurrentSyncs).toBe(1);
    });

    it('should log the failure rather than leave the rejection unhandled', async () => {
      const cause = new Error('Unexpected');
      sync.mockRejectedValueOnce(cause);
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL);
      await gatewaySynchronizer.onApplicationShutdown();

      expect(loggingService.error).toHaveBeenCalledWith(expect.objectContaining({ cause }));
    });

    it('should stop synchronizing once the application shuts down', async () => {
      gatewaySynchronizer.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL + SYNC_DURATION);
      expect(sync).toHaveBeenCalledOnce();

      await gatewaySynchronizer.onApplicationShutdown();
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL * 20);

      expect(sync).toHaveBeenCalledOnce();
    });

    it('should abandon a pass that has run for five minutes, so a stalled synchronization cannot halt the loop', async () => {
      sync.mockImplementationOnce(() => Promise.withResolvers<void>().promise);
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL + FIVE_MINUTES);

      expect(loggingService.error).toHaveBeenCalledWith(expect.objectContaining({ cause: expect.any(Error) }));

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL + SYNC_DURATION);
      expect(sync).toHaveBeenCalledTimes(2);
    });

    it('should not abandon a pass that finishes within five minutes', async () => {
      sync.mockImplementationOnce(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, FIVE_MINUTES - 1);
        });
      });
      gatewaySynchronizer.onApplicationBootstrap();

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL + FIVE_MINUTES);

      expect(loggingService.error).not.toHaveBeenCalled();
    });

    it('should await the in-flight synchronization on shutdown, so no pass outlives the application', async () => {
      gatewaySynchronizer.onApplicationBootstrap();
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL);
      expect(concurrentSyncs).toBe(1);

      const shutdown = gatewaySynchronizer.onApplicationShutdown();
      await vi.advanceTimersByTimeAsync(SYNC_DURATION);
      await shutdown;

      expect(concurrentSyncs).toBe(0);
      expect(sync).toHaveBeenCalledOnce();
    });
  });
});
