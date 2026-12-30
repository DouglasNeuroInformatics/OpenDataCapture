import type { Server } from 'node:http';

import { HybridCrypto } from '@douglasneuroinformatics/libcrypto';
import type { DecryptParams } from '@douglasneuroinformatics/libcrypto';
import type { ReleaseInfo } from '@opendatacapture/schemas/setup';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getActiveLanguages } from '@/lib/setup-state';
import { apiKeyMiddleware } from '@/middleware/api-key.middleware';
import { errorHandlerMiddleware } from '@/middleware/error-handler.middleware';
import { generateToken } from '@/utils/auth';

import { apiRouter, submissionRouter } from '../api.router';

const { API_KEY, logger, prisma } = vi.hoisted(() => ({
  API_KEY: 'k'.repeat(32),
  logger: { error: vi.fn() },
  prisma: {
    $transaction: vi.fn(),
    remoteAssignmentModel: {
      create: vi.fn(),
      delete: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn()
    }
  }
}));

vi.mock('@/config', () => ({ config: { apiKey: API_KEY } }));
vi.mock('@/lib/prisma', () => ({ prisma }));
vi.mock('@/logger', () => ({ logger }));

const release: ReleaseInfo = { buildTime: 0, type: 'production', version: '1.0.0' };

const instrumentContainer = {
  bundle: 'export default {}',
  id: 'instrument-1',
  kind: 'FORM'
};

const assignment = {
  completedAt: null,
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  groupId: 'group-1',
  id: 'assignment-1',
  instrumentId: 'instrument-1',
  publicKey: [1, 2, 3],
  status: 'OUTSTANDING',
  subjectId: 'subject-1',
  url: 'http://localhost:3500/assignments/assignment-1'
};

let baseUrl: string;
let server: Server;

/** Sends what the caller of the route holds: the API its key, and a patient the token of their assignment. */
function request(
  method: string,
  path: string,
  body?: unknown,
  credential = method === 'PATCH' ? generateToken(path.split('/').at(-1)!) : API_KEY
) {
  return fetch(`${baseUrl}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
    method
  });
}

const seriesContainer = {
  bundle: 'export default {}',
  id: 'series-1',
  items: [instrumentContainer, instrumentContainer, instrumentContainer],
  kind: 'SERIES'
};

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);

type StoredSubmission = {
  completedAt?: Date | null;
  encryptedData: null | string;
  expiresAt?: Date;
  symmetricKey: null | string;
  target?: typeof instrumentContainer | typeof seriesContainer;
};

/** Stands in for the assignment's row, so that a submission is judged against what earlier ones stored. */
async function createStoredAssignment(id: string, { target = instrumentContainer, ...stored }: StoredSubmission) {
  const { privateKey, publicKey } = await HybridCrypto.generateKeyPair();
  const row = {
    completedAt: null,
    expiresAt: hoursFromNow(24),
    expiryTimeZone: 'UTC',
    ...stored,
    getPublicKey: () => Promise.resolve(publicKey),
    id,
    targetStringified: JSON.stringify(target)
  };
  prisma.remoteAssignmentModel.findFirst.mockImplementation(() => Promise.resolve({ ...row }));
  prisma.remoteAssignmentModel.updateMany.mockImplementation(({ data, where }) => {
    const isMatch = where.encryptedData === row.encryptedData;
    if (isMatch) {
      Object.assign(row, data);
    }
    return Promise.resolve({ count: isMatch ? 1 : 0 });
  });
  return { privateKey, row };
}

function decrypt(privateKey: DecryptParams['privateKey'], encryptedData: string, symmetricKey: string) {
  return HybridCrypto.decrypt({
    cipherText: Buffer.from(encryptedData, 'base64'),
    privateKey,
    symmetricKey: Buffer.from(symmetricKey, 'base64')
  });
}

describe('apiRouter', () => {
  beforeAll(async () => {
    vi.stubGlobal('__RELEASE__', release);
    const app = express();
    app.use('/api', submissionRouter);
    app.use('/api', apiKeyMiddleware, apiRouter);
    app.use(errorHandlerMiddleware);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null) {
      throw new Error('Expected the test server to listen on a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api`;
  });

  afterAll(() => {
    server.close();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['GET', '/assignments'],
    ['DELETE', '/assignments/assignment-1'],
    ['PUT', '/setup-state']
  ])('should refuse the token of an assignment for %s %s, so a patient can only submit', async (method, path) => {
    const response = await request(method, path, undefined, generateToken('assignment-1'));
    expect(response.status).toBe(401);
  });

  describe('request bodies', () => {
    /** Not JSON, so a route that parses the body before it refuses the request answers 400 in place of the refusal. */
    const sendUnparsableBody = (method: string, path: string, credential?: string) => {
      return fetch(`${baseUrl}${path}`, {
        body: '{',
        headers: { ...(credential && { Authorization: `Bearer ${credential}` }), 'Content-Type': 'application/json' },
        method
      });
    };

    it('should refuse a submission without the token of its assignment before parsing its body, so only a verified patient can have megabytes parsed', async () => {
      const response = await sendUnparsableBody('PATCH', '/assignments/own', generateToken('other'));
      expect(response.status).toBe(401);
    });

    it('should answer 400 to a submission that is not JSON, since the fault is in the request and not in the gateway', async () => {
      const response = await sendUnparsableBody('PATCH', '/assignments/own', generateToken('own'));
      expect(response.status).toBe(400);
    });

    it('should leave the body of a request to the health check unparsed, since that request is let through without the API key', async () => {
      const response = await sendUnparsableBody('POST', '/healthcheck');
      expect(response.status).toBe(404);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('should accept an assignment larger than the express default, so a large instrument bundle can be stored', async () => {
      const { instrumentId: _instrumentId, ...remoteAssignment } = assignment;
      const response = await request('POST', '/assignments', {
        ...remoteAssignment,
        instrumentContainer: { ...instrumentContainer, bundle: 'x'.repeat(1_000_000) }
      });
      expect(response.status).toBe(201);
    });
  });

  describe('GET /assignments', () => {
    it('should list every assignment, since the API reconciles the whole set on each sync', async () => {
      const row = { expiresAt: hoursFromNow(1), expiryTimeZone: 'UTC', id: 'assignment-1', status: 'OUTSTANDING' };
      prisma.remoteAssignmentModel.findMany.mockResolvedValueOnce([row]);
      const response = await request('GET', '/assignments');
      expect(await response.json()).toEqual([{ ...row, expiresAt: row.expiresAt.toISOString() }]);
      expect(prisma.remoteAssignmentModel.findMany).toHaveBeenCalledWith();
    });

    it('should report an assignment nobody completed in time as expired, so the API imports what it has and deletes it', async () => {
      const row = { expiresAt: hoursFromNow(-3), expiryTimeZone: 'UTC', id: 'assignment-1', status: 'OUTSTANDING' };
      prisma.remoteAssignmentModel.findMany.mockResolvedValueOnce([row]);
      const response = await request('GET', '/assignments');
      expect(await response.json()).toMatchObject([{ status: 'EXPIRED' }]);
    });

    it('should report an expired series that was started only to an API that imports it, since an older one deletes it', async () => {
      const row = {
        encryptedData: '$first',
        expiresAt: hoursFromNow(-3),
        expiryTimeZone: 'UTC',
        status: 'OUTSTANDING'
      };
      prisma.remoteAssignmentModel.findMany.mockResolvedValue([row]);
      const olderResponse = await request('GET', '/assignments');
      expect(await olderResponse.json()).toMatchObject([{ status: 'OUTSTANDING' }]);
      const response = await request('GET', '/assignments?importsExpiredSeries=true');
      expect(await response.json()).toMatchObject([{ status: 'EXPIRED' }]);
    });
  });

  describe('POST /assignments', () => {
    it('should reject an invalid assignment without writing anything', async () => {
      const response = await request('POST', '/assignments', { id: 'assignment-1' });
      expect(response.status).toBe(400);
      expect(logger.error).toHaveBeenCalled();
      expect(prisma.remoteAssignmentModel.create).not.toHaveBeenCalled();
    });

    it('should store the public key as bytes and the container as JSON, since SQLite has neither column type', async () => {
      const { instrumentId: _instrumentId, ...remoteAssignment } = assignment;
      const response = await request('POST', '/assignments', { ...remoteAssignment, instrumentContainer });
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ success: true });
      const { data } = prisma.remoteAssignmentModel.create.mock.lastCall![0];
      expect(data).toMatchObject({ id: 'assignment-1', rawPublicKey: Buffer.from([1, 2, 3]) });
      expect(JSON.parse(data.targetStringified)).toEqual(instrumentContainer);
    });

    it('should store the redirect URL, so the page served for the assignment can send the subject on', async () => {
      const { instrumentId: _instrumentId, ...remoteAssignment } = assignment;
      const response = await request('POST', '/assignments', {
        ...remoteAssignment,
        instrumentContainer,
        redirectUrl: 'https://example.com/done'
      });
      expect(response.status).toBe(201);
      expect(prisma.remoteAssignmentModel.create.mock.lastCall![0].data).toMatchObject({
        redirectUrl: 'https://example.com/done'
      });
    });

    it('should store whether the expiry came with a time zone, so a link that ends with the day picked can be told from an older one', async () => {
      const { instrumentId: _instrumentId, ...remoteAssignment } = assignment;
      await request('POST', '/assignments', {
        ...remoteAssignment,
        expiryTimeZone: 'America/Toronto',
        instrumentContainer
      });
      expect(prisma.remoteAssignmentModel.create.mock.lastCall![0].data.expiryTimeZone).toBe('America/Toronto');
      await request('POST', '/assignments', { ...remoteAssignment, expiryTimeZone: null, instrumentContainer });
      expect(prisma.remoteAssignmentModel.create.mock.lastCall![0].data.expiryTimeZone).toBeNull();
    });

    it('should refuse a redirect URL that is not https, whatever sent it', async () => {
      const { instrumentId: _instrumentId, ...remoteAssignment } = assignment;
      const response = await request('POST', '/assignments', {
        ...remoteAssignment,
        instrumentContainer,
        redirectUrl: 'javascript:alert(1)'
      });
      expect(response.status).toBe(400);
      expect(prisma.remoteAssignmentModel.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /assignments/bulk', () => {
    it('should reject a malformed batch without writing anything', async () => {
      const response = await request('POST', '/assignments/bulk', { assignments: [] });
      expect(response.status).toBe(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('should reject a batch referencing an instrument it did not send, so no assignment is half-created', async () => {
      const response = await request('POST', '/assignments/bulk', {
        assignments: [assignment, { ...assignment, id: 'assignment-2', instrumentId: 'instrument-2' }],
        instruments: [{ instrumentContainer, instrumentId: 'instrument-1' }]
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        message: 'Missing instrument container for assignment: assignment-2'
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('should write every assignment in one transaction, so a failure leaves none behind', async () => {
      prisma.remoteAssignmentModel.create.mockReturnValueOnce('assignment-1').mockReturnValueOnce('assignment-2');
      const response = await request('POST', '/assignments/bulk', {
        assignments: [assignment, { ...assignment, expiryTimeZone: 'Asia/Tokyo', id: 'assignment-2' }],
        instruments: [{ instrumentContainer, instrumentId: 'instrument-1' }]
      });
      expect(response.status).toBe(201);
      expect(prisma.$transaction).toHaveBeenCalledWith(['assignment-1', 'assignment-2']);
      const { data } = prisma.remoteAssignmentModel.create.mock.lastCall![0];
      expect(data).toMatchObject({
        expiryTimeZone: 'Asia/Tokyo',
        id: 'assignment-2',
        rawPublicKey: Buffer.from([1, 2, 3])
      });
      expect(JSON.parse(data.targetStringified)).toEqual(instrumentContainer);
    });
  });

  describe('PATCH /assignments/:id', () => {
    it.each(['/assignments/own', '/assignments/own/', '/assignments/%6Fwn', '/Assignments/own'])(
      'should accept the token of the assignment that %s is routed to',
      async (path) => {
        const { row } = await createStoredAssignment('own', { encryptedData: null, symmetricKey: null });
        const response = await request('PATCH', path, { data: 1, kind: 'SCALAR' }, generateToken('own'));
        expect(response.status).toBe(200);
        expect(row.encryptedData).not.toBeNull();
      }
    );

    it.each([
      '/assignments/own',
      '/assignments/own/',
      '/assignments/%6Fwn',
      '/Assignments/own?from=/api/assignments/other',
      '/assignments/own?from=/api/assignments/other'
    ])('should refuse the token of any assignment but the one that %s is routed to', async (path) => {
      await createStoredAssignment('own', { encryptedData: null, symmetricKey: null });
      const response = await request('PATCH', path, { data: 1, kind: 'SCALAR' }, generateToken('other'));
      expect(response.status).toBe(401);
      expect(prisma.remoteAssignmentModel.findFirst).not.toHaveBeenCalled();
    });

    it('should tell a patient whose assignment was deleted apart from other failures, since it may be one they completed', async () => {
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce(null);
      const response = await request('PATCH', '/assignments/missing', { data: 1, kind: 'SCALAR' });
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: 'ASSIGNMENT_NOT_FOUND' });
    });

    it('should reject an invalid update without writing anything', async () => {
      const response = await request('PATCH', '/assignments/invalid-body', { data: 1, kind: 'UNKNOWN' });
      expect(response.status).toBe(400);
      expect(prisma.remoteAssignmentModel.updateMany).not.toHaveBeenCalled();
    });

    it('should replace the data of a scalar assignment with ciphertext only its owner can decrypt', async () => {
      const { privateKey, row } = await createStoredAssignment('scalar', { encryptedData: 'old', symmetricKey: 'old' });
      const response = await request('PATCH', '/assignments/scalar', { data: { score: 1 }, kind: 'SCALAR' });
      expect(response.status).toBe(200);
      expect(await decrypt(privateKey, row.encryptedData!, row.symmetricKey!)).toBe(JSON.stringify({ score: 1 }));
    });

    it('should leave an in-progress assignment undated, so the patient can keep submitting', async () => {
      await createStoredAssignment('in-progress', { encryptedData: null, symmetricKey: null });
      await request('PATCH', '/assignments/in-progress', { data: 1, kind: 'SCALAR' });
      expect(prisma.remoteAssignmentModel.updateMany.mock.lastCall![0].data.completedAt).toBeUndefined();
    });

    it('should date a completed assignment, so it cannot be submitted again', async () => {
      await createStoredAssignment('complete', { encryptedData: null, symmetricKey: null });
      await request('PATCH', '/assignments/complete', { data: 1, kind: 'SCALAR', status: 'COMPLETE' });
      expect(prisma.remoteAssignmentModel.updateMany).toHaveBeenCalledWith({
        data: expect.objectContaining({ completedAt: expect.any(Date), status: 'COMPLETE' }),
        where: { encryptedData: null, id: 'complete' }
      });
    });

    it('should refuse a submission to a completed assignment, so the answers awaiting import are never replaced', async () => {
      await createStoredAssignment('completed', {
        completedAt: new Date(),
        encryptedData: 'data',
        symmetricKey: 'key'
      });
      const response = await request('PATCH', '/assignments/completed', { data: 1, kind: 'SCALAR' });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'ASSIGNMENT_COMPLETED' });
      expect(prisma.remoteAssignmentModel.updateMany).not.toHaveBeenCalled();
    });

    it('should store what a page left open sends for two hours after the link expires, and nothing later', async () => {
      const submission = { data: 1, kind: 'SCALAR', status: 'COMPLETE' };
      const { row } = await createStoredAssignment('late', {
        encryptedData: null,
        expiresAt: hoursFromNow(-3),
        symmetricKey: null
      });
      const refused = await request('PATCH', '/assignments/late', submission);
      expect(await refused.json()).toMatchObject({ code: 'ASSIGNMENT_EXPIRED', statusCode: 410 });
      expect(row.encryptedData).toBeNull();
      row.expiresAt = hoursFromNow(-1);
      expect((await request('PATCH', '/assignments/late', submission)).status).toBe(200);
      expect(row.encryptedData).not.toBeNull();
    });

    it('should tell a patient who sends their last submission again that it was received', async () => {
      await createStoredAssignment('last-repeat', { encryptedData: null, symmetricKey: null });
      const submission = { data: 1, kind: 'SCALAR', status: 'COMPLETE' };
      await request('PATCH', '/assignments/last-repeat', submission);
      const response = await request('PATCH', '/assignments/last-repeat', submission);
      expect(await response.json()).toMatchObject({ code: 'ASSIGNMENT_COMPLETED', statusCode: 409 });
    });

    it('should start a series with a leading separator, so the first item is counted as submitted', async () => {
      const { privateKey, row } = await createStoredAssignment('series-first', {
        encryptedData: null,
        symmetricKey: null,
        target: seriesContainer
      });
      const submission = { data: { item: 1 }, itemIndex: 0, kind: 'SERIES' };
      const response = await request('PATCH', '/assignments/series-first', submission);
      expect(response.status).toBe(200);
      const [emptyData, cipherText] = row.encryptedData!.split('$');
      const [emptyKey, symmetricKey] = row.symmetricKey!.split('$');
      expect([emptyData, emptyKey]).toEqual(['', '']);
      expect(await decrypt(privateKey, cipherText!, symmetricKey!)).toBe(JSON.stringify({ item: 1 }));
    });

    it('should record when each series item is submitted, which dates its record if the series is never finished', async () => {
      await createStoredAssignment('dated', { encryptedData: null, symmetricKey: null, target: seriesContainer });
      await request('PATCH', '/assignments/dated', { data: 1, itemIndex: 0, kind: 'SERIES' });
      const { data } = prisma.remoteAssignmentModel.updateMany.mock.lastCall![0];
      expect(data).toMatchObject({ completedAt: undefined, lastSubmittedAt: expect.any(Date) });
    });

    it('should store a series item once when it is submitted again, as after a save that timed out in the browser', async () => {
      const { row } = await createStoredAssignment('series-repeat', {
        encryptedData: null,
        symmetricKey: null,
        target: seriesContainer
      });
      const submission = { data: { item: 1 }, itemIndex: 0, kind: 'SERIES' };
      await request('PATCH', '/assignments/series-repeat', submission);
      const response = await request('PATCH', '/assignments/series-repeat', submission);
      expect(row.encryptedData).toMatch(/^\$[^$]+$/);
      expect(row.symmetricKey).toMatch(/^\$[^$]+$/);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
    });

    it.each([
      ['a scalar update, which would replace every item', { data: 1, kind: 'SCALAR', status: 'COMPLETE' }],
      ['a last item that leaves the series open', { data: 1, itemIndex: 2, kind: 'SERIES' }],
      ['an item without answers, which could not be imported', { itemIndex: 2, kind: 'SERIES', status: 'COMPLETE' }]
    ])('should refuse %s, keeping the stored items and the position open', async (_, submission) => {
      const stored = { encryptedData: '$data-1$data-2', symmetricKey: '$key-1$key-2' };
      const { row } = await createStoredAssignment('series-refusal', { ...stored, target: seriesContainer });
      expect((await request('PATCH', '/assignments/series-refusal', submission)).status).toBe(400);
      expect(row).toMatchObject({ completedAt: null, ...stored });
      const retry = { data: { item: 3 }, itemIndex: 2, kind: 'SERIES', status: 'COMPLETE' };
      expect((await request('PATCH', '/assignments/series-refusal', retry)).status).toBe(200);
    });

    it('should refuse an item past the end of a series, which the API would reject with every other item', async () => {
      const stored = { encryptedData: '$data-1$data-2$data-3', symmetricKey: '$key-1$key-2$key-3' };
      const { row } = await createStoredAssignment('series-past-end', { ...stored, target: seriesContainer });
      const submission = { data: 1, itemIndex: 3, kind: 'SERIES', status: 'COMPLETE' };
      expect((await request('PATCH', '/assignments/series-past-end', submission)).status).toBe(400);
      expect(row).toMatchObject({ completedAt: null, ...stored });
    });

    it('should refuse a series item for a scalar instrument, which the API could not import', async () => {
      const { row } = await createStoredAssignment('scalar-refusal', { encryptedData: null, symmetricKey: null });
      const submission = { data: 1, itemIndex: 0, kind: 'SERIES', status: 'COMPLETE' };
      expect((await request('PATCH', '/assignments/scalar-refusal', submission)).status).toBe(400);
      expect(row).toMatchObject({ completedAt: null, encryptedData: null });
    });

    it('should let a series end before its last item, as when consent is declined', async () => {
      const { row } = await createStoredAssignment('series-early', {
        encryptedData: null,
        symmetricKey: null,
        target: seriesContainer
      });
      const submission = { data: { consent: false }, itemIndex: 0, kind: 'SERIES', status: 'COMPLETE' };
      expect((await request('PATCH', '/assignments/series-early', submission)).status).toBe(200);
      expect(row.completedAt).toBeInstanceOf(Date);
    });

    it('should append a series item to the items already stored rather than replacing them', async () => {
      const { row } = await createStoredAssignment('series-next', {
        encryptedData: '$data-1',
        symmetricKey: '$key-1',
        target: seriesContainer
      });
      await request('PATCH', '/assignments/series-next', { data: { item: 2 }, itemIndex: 1, kind: 'SERIES' });
      expect(row.encryptedData).toMatch(/^\$data-1\$[^$]+$/);
      expect(row.symmetricKey).toMatch(/^\$key-1\$[^$]+$/);
    });

    it('should store one of two submissions of an item that arrive together, so neither overwrites the other', async () => {
      const { row } = await createStoredAssignment('series-race', {
        encryptedData: null,
        symmetricKey: null,
        target: seriesContainer
      });
      const submission = { data: { item: 1 }, itemIndex: 0, kind: 'SERIES' };
      // The first read is answered with the row as it was before the other submission was stored.
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce({ ...row });
      Object.assign(row, { encryptedData: '$other-data', symmetricKey: '$other-key' });
      const response = await request('PATCH', '/assignments/series-race', submission);
      expect(await response.json()).toMatchObject({ code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      expect(row).toMatchObject({ encryptedData: '$other-data', symmetricKey: '$other-key' });
    });
  });

  describe('DELETE /assignments/:id', () => {
    it('should respond with not found without deleting anything when the assignment does not exist', async () => {
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce(null);
      const response = await request('DELETE', '/assignments/missing');
      expect(response.status).toBe(404);
      expect(prisma.remoteAssignmentModel.delete).not.toHaveBeenCalled();
    });

    it('should delete an existing assignment, so its link stops working once the API withdraws it', async () => {
      prisma.remoteAssignmentModel.findFirst.mockResolvedValueOnce({ id: 'assignment-1' });
      const response = await request('DELETE', '/assignments/assignment-1');
      expect(response.status).toBe(200);
      expect(prisma.remoteAssignmentModel.delete).toHaveBeenCalledWith({ where: { id: 'assignment-1' } });
    });
  });

  describe('PUT /setup-state', () => {
    it('should reject an invalid setup state and keep the current one', async () => {
      const before = getActiveLanguages();
      const response = await request('PUT', '/setup-state', { activeLanguages: [] });
      expect(response.status).toBe(400);
      expect(getActiveLanguages()).toEqual(before);
    });

    it('should replace the setup state with the one pushed by the API', async () => {
      const response = await request('PUT', '/setup-state', { activeLanguages: ['es'] });
      expect(response.status).toBe(204);
      expect(getActiveLanguages()).toEqual(['es']);
    });
  });

  describe('GET /healthcheck', () => {
    it('should report the release the gateway was built from, so the API can detect a version mismatch', async () => {
      const response = await request('GET', '/healthcheck');
      expect(await response.json()).toEqual({ ok: true, release, status: 200, uptime: expect.any(Number) });
    });
  });
});
