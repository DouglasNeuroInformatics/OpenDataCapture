import { randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite } from '../helpers';

/** A file instrument, importing zod as `scoreFormBundle` does and for the same reason. */
const fileBundle = `(async () => {
  const { z } = await import(${JSON.stringify(import.meta.resolve('zod/v4'))});
  return {
    __runtimeVersion: 1,
    content: { fileGroups: [{ basename: 'scan', count: { max: 1, min: 1 }, label: 'Scan', type: null }] },
    details: { description: 'One file', license: 'Apache-2.0', title: 'File Upload Completion' },
    internal: { edition: 1, name: 'FILE_UPLOAD_COMPLETION' },
    kind: 'FILE',
    language: 'en',
    measures: null,
    tags: [],
    validationSchema: z.any()
  };
})()`;

export default defineSuite('file upload completion', function () {
  let prisma: RuntimePrismaClient;
  let headers: { authorization: string };
  let instrumentId: string;

  const createPendingRecord = async () => {
    const { id: subjectId } = await prisma.subject.create({ data: { id: `file-completion-${randomUUID()}` } });
    const { id: sessionId } = await prisma.session.create({
      data: { date: new Date(), subjectId, type: 'IN_PERSON' }
    });
    const { id } = await prisma.instrumentRecord.create({
      data: { date: new Date(), instrumentId, pending: true, sessionId, subjectId }
    });
    return id;
  };

  const complete = async (recordId: string) => {
    const response = await this.app.inject({
      headers,
      method: 'POST',
      payload: { uploads: { scan: [{ location: { basename: 'scan', index: 0 }, name: 'scan.txt', size: 4 }] } },
      url: `/v1/instrument-records/${recordId}/files/upload-complete`
    });
    return response.statusCode;
  };

  beforeAll(async () => {
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
    instrumentId = (await this.app.get(InstrumentsService).create({ bundle: fileBundle })).id;
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: 'DataCapture2025_Test', username: 'admin' },
      url: '/v1/auth/login'
    });
    headers = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should store the files once when the request to complete a record is repeated while the first is in progress', async () => {
    const recordId = await createPendingRecord();

    const statuses = await Promise.all([complete(recordId), complete(recordId), complete(recordId)]);

    expect(statuses.toSorted()).toEqual([201, 409, 409]);
    await expect(prisma.instrumentRecordFile.count({ where: { recordId } })).resolves.toBe(1);
    await expect(complete(recordId)).resolves.toBe(409);
  });

  it('should answer 404 and store no file when the record is deleted while it is being completed', async () => {
    const recordId = await createPendingRecord();
    const instrumentsService = this.app.get(InstrumentsService);
    const findById = instrumentsService.findById.bind(instrumentsService);
    // The instrument is looked up between the check that the record is pending and the write.
    vi.spyOn(instrumentsService, 'findById').mockImplementationOnce(async (...args) => {
      await prisma.instrumentRecord.delete({ where: { id: recordId } });
      return findById(...args);
    });

    await expect(complete(recordId)).resolves.toBe(404);
    await expect(prisma.instrumentRecordFile.count({ where: { recordId } })).resolves.toBe(0);
  });
});
