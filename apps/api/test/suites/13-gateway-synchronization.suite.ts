import { randomUUID } from 'node:crypto';

import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { RemoteAssignment } from '@opendatacapture/schemas/assignment';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import { AssignmentsService } from '@/assignments/assignments.service';
import type { RuntimePrismaClient } from '@/core/prisma';
import { GatewayService } from '@/gateway/gateway.service';
import { GatewaySynchronizer } from '@/gateway/gateway.synchronizer';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';
import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite, scoreFormBundle } from '../helpers';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.130';

const FORM_NAME = 'GATEWAY_SYNCHRONIZATION';

const SERIES_BUNDLE = `(async () => ({
  __runtimeVersion: 1,
  content: [{ edition: 1, name: '${FORM_NAME}' }, { edition: 1, name: '${FORM_NAME}' }],
  details: { description: 'A series', license: 'Apache-2.0', title: 'Gateway Synchronization' },
  kind: 'SERIES',
  language: 'en',
  tags: []
}))()`;

/**
 * An import is undone by the database, which the unit tests mock. Runs last, since it stops the
 * passes the application runs by itself, which would otherwise import beside the ones started here.
 */
export default defineSuite('gateway synchronization', function () {
  let prisma: RuntimePrismaClient;
  let synchronizer: GatewaySynchronizer;
  let adminHeaders: { authorization: string };
  let formId: string;
  let groupId: string;
  let seriesId: string;
  let deleteRemoteAssignment: MockInstance<GatewayService['deleteRemoteAssignment']>;

  /** What the gateway stores, by the id of the assignment. */
  const remoteAssignments = new Map<string, RemoteAssignment>();

  /** An assignment whose subject has submitted the given scores, each to one item if it is of a series. */
  const submitAssignment = async (instrumentId: string, scores: number[]) => {
    const { privateKey, publicKey } = await HybridCrypto.generateKeyPair();
    const { id: subjectId } = await prisma.subject.create({
      data: { groupIds: [groupId], id: `synchronized-${randomUUID()}` }
    });
    const assignment = await prisma.assignment.create({
      data: {
        encryptionKeyPair: {
          privateKey: Buffer.from(await HybridCrypto.serializePrivateKey(privateKey)),
          publicKey: Buffer.from(await HybridCrypto.serializePublicKey(publicKey))
        },
        expiresAt: new Date(Date.now() + 86_400_000),
        groupId,
        id: randomUUID(),
        instrumentId,
        status: 'OUTSTANDING',
        subjectId,
        url: 'https://gateway.example.org'
      }
    });
    const prefix = instrumentId === seriesId ? '$' : '';
    let encryptedData = '';
    let symmetricKey = '';
    for (const score of scores) {
      const encrypted = await HybridCrypto.encrypt({ plainText: JSON.stringify({ score }), publicKey });
      encryptedData += prefix + Buffer.from(encrypted.cipherText).toString('base64');
      symmetricKey += prefix + Buffer.from(encrypted.symmetricKey).toString('base64');
    }
    remoteAssignments.set(assignment.id, {
      ...assignment,
      completedAt: new Date(),
      encryptedData,
      status: 'COMPLETE',
      symmetricKey
    });
    return assignment;
  };

  const findImport = async ({ id, subjectId }: { id: string; subjectId: string }) => {
    const { status } = await prisma.assignment.findUniqueOrThrow({ where: { id } });
    const records = await prisma.instrumentRecord.findMany({ where: { subjectId } });
    const sessionCount = await prisma.session.count({ where: { subjectId } });
    return { linkedIds: records.map(({ assignmentId }) => assignmentId), sessionCount, status };
  };

  beforeAll(async () => {
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
    synchronizer = this.app.get(GatewaySynchronizer);
    await synchronizer.onApplicationShutdown();
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: 'DataCapture2025_Test', username: 'admin' },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(200);
    adminHeaders = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
    formId = (await this.app.get(InstrumentsService).create({ bundle: scoreFormBundle(FORM_NAME) })).id;
    groupId = (
      await prisma.group.create({
        data: {
          accessibleInstrumentIds: [formId],
          name: `Gateway Synchronization ${randomUUID()}`,
          settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
          type: 'RESEARCH'
        }
      })
    ).id;
    seriesId = (
      await prisma.instrument.create({
        data: { bundle: SERIES_BUNDLE, groupIds: [groupId], id: `synchronized-${randomUUID()}`, seriesGroupId: groupId }
      })
    ).id;
  });

  beforeEach(() => {
    remoteAssignments.clear();
    const gatewayService = this.app.get(GatewayService);
    vi.spyOn(gatewayService, 'updateRemoteSetupState').mockResolvedValue(undefined);
    vi.spyOn(gatewayService, 'fetchRemoteAssignments').mockImplementation(() => {
      return Promise.resolve([...remoteAssignments.values()]);
    });
    deleteRemoteAssignment = vi.spyOn(gatewayService, 'deleteRemoteAssignment').mockImplementation((id) => {
      return remoteAssignments.delete(id)
        ? Promise.resolve({ success: true })
        : Promise.reject(new Error(`Failed to Find Assignment with ID: ${id}`));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should keep the answers when the gateway deletes its copy but its reply never arrives', async () => {
    const assignment = await submitAssignment(formId, [1]);
    deleteRemoteAssignment.mockImplementationOnce((id) => {
      remoteAssignments.delete(id);
      return Promise.reject(new Error('socket hang up'));
    });
    await synchronizer.sync();
    await synchronizer.sync();
    expect(await findImport(assignment)).toEqual({ linkedIds: [assignment.id], sessionCount: 1, status: 'COMPLETE' });
  });

  it('should delete a copy the gateway failed to delete on the next pass, without importing it again', async () => {
    const assignment = await submitAssignment(formId, [1]);
    deleteRemoteAssignment.mockRejectedValueOnce(new Error('Unreachable'));
    await synchronizer.sync();
    await synchronizer.sync();
    expect(await findImport(assignment)).toEqual({ linkedIds: [assignment.id], sessionCount: 1, status: 'COMPLETE' });
    expect(remoteAssignments.size).toBe(0);
  });

  it('should discard the answers to an assignment canceled here that the gateway still lists', async () => {
    const assignment = await submitAssignment(formId, [1]);
    await prisma.assignment.update({ data: { status: 'CANCELED' }, where: { id: assignment.id } });
    await synchronizer.sync();
    expect(await findImport(assignment)).toEqual({ linkedIds: [], sessionCount: 0, status: 'CANCELED' });
    expect(remoteAssignments.size).toBe(0);
  });

  it('should refuse a cancellation whose assignment was imported before it could be recorded, and keep the answers', async () => {
    const assignment = await submitAssignment(formId, [1]);
    deleteRemoteAssignment.mockImplementationOnce(async () => {
      await synchronizer.sync();
      return { success: true };
    });
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'PATCH',
      payload: { status: 'CANCELED' },
      url: `/v1/assignments/${assignment.id}`
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(await findImport(assignment)).toEqual({ linkedIds: [assignment.id], sessionCount: 1, status: 'COMPLETE' });
  });

  it('should store nothing and keep the copy on the gateway when the status cannot be recorded', async () => {
    const assignment = await submitAssignment(formId, [1]);
    vi.spyOn(this.app.get(AssignmentsService), 'updateStatusById').mockRejectedValueOnce(new Error('Unreachable'));
    await synchronizer.sync();
    expect(await findImport(assignment)).toEqual({ linkedIds: [], sessionCount: 0, status: 'OUTSTANDING' });
    expect(remoteAssignments.has(assignment.id)).toBe(true);
  });

  it('should store no part of a series before all of it, so that a crash leaves nothing to import twice', async () => {
    const assignment = await submitAssignment(seriesId, [1, 2]);
    const instrumentRecordsService = this.app.get(InstrumentRecordsService);
    const create = instrumentRecordsService.create.bind(instrumentRecordsService);
    const secondItem = Promise.withResolvers<never>();
    const createSpy = vi
      .spyOn(instrumentRecordsService, 'create')
      .mockImplementationOnce(create)
      .mockReturnValueOnce(secondItem.promise);
    const pass = synchronizer.sync();
    await vi.waitFor(() => expect(createSpy).toHaveBeenCalledTimes(2));
    expect(await findImport(assignment)).toEqual({ linkedIds: [], sessionCount: 0, status: 'OUTSTANDING' });
    secondItem.reject(new Error('Interrupted'));
    await pass;
  });

  it('should import every item of a series once after an import that failed between two of them', async () => {
    const assignment = await submitAssignment(seriesId, [1, 2]);
    const instrumentRecordsService = this.app.get(InstrumentRecordsService);
    vi.spyOn(instrumentRecordsService, 'create')
      .mockImplementationOnce(instrumentRecordsService.create.bind(instrumentRecordsService))
      .mockRejectedValueOnce(new Error('Interrupted'));
    await synchronizer.sync();
    await synchronizer.sync();
    expect(await findImport(assignment)).toEqual({
      linkedIds: [assignment.id, assignment.id],
      sessionCount: 1,
      status: 'COMPLETE'
    });
  });

  // One that ran for too long is abandoned but goes on beside the next.
  it('should import the answers once when two passes run at the same time', async () => {
    const assignment = await submitAssignment(formId, [1]);
    await Promise.all([synchronizer.sync(), synchronizer.sync()]);
    expect(await findImport(assignment)).toEqual({ linkedIds: [assignment.id], sessionCount: 1, status: 'COMPLETE' });
  });
});
