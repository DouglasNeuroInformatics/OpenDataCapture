import { randomUUID } from 'node:crypto';

import type { InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { Session } from '@opendatacapture/schemas/session';
import { beforeAll, expect, it } from 'vitest';

import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite } from '../helpers';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.120';

/** The bundle imports the api's own zod by its file URL, for the reason `scoreFormBundle` gives. */
const INSTRUMENT_BUNDLE = `(async () => {
  const { z } = await import(${JSON.stringify(import.meta.resolve('zod/v4'))});
  return {
    __runtimeVersion: 1,
    content: {
      medications: {
        kind: 'record-array',
        label: 'Medications',
        fieldset: { name: { kind: 'string', label: 'Name', variant: 'input' } }
      },
      reasons: { kind: 'set', label: 'Reasons', options: { FRIENDS: 'Friends', MONEY: 'Money' }, variant: 'listbox' },
      score: { kind: 'number', label: 'Score', variant: 'input' },
      visitDate: { kind: 'date', label: 'Visit Date' }
    },
    details: { description: 'A form with a record array, a set and a date', license: 'Apache-2.0', title: 'Record Update' },
    internal: { edition: 1, name: 'RECORD_UPDATE' },
    kind: 'FORM',
    language: 'en',
    measures: null,
    tags: [],
    validationSchema: z.object({
      medications: z.array(z.object({ name: z.string() })),
      reasons: z.set(z.enum(['FRIENDS', 'MONEY'])),
      score: z.number(),
      visitDate: z.date()
    })
  };
})()`;

const DATA = {
  medications: [{ name: 'A' }, { name: 'B' }],
  reasons: { __deserializedType: 'Set', __isSerializedType: true, value: ['MONEY'] },
  score: 1,
  visitDate: { __deserializedType: 'Date', __isSerializedType: true, value: '2024-01-01T00:00:00.000Z' }
};

/**
 * The service's unit tests mock the stored row, so what a create writes, an update reads back and
 * merges into, and a later read returns is asserted here against a real one.
 */
export default defineSuite('instrument record update', function () {
  let adminHeaders: { authorization: string };
  let recordId: string;

  const updateData = async (data: object, expectedStatusCode = 200) => {
    const update = await this.app.inject({
      headers: adminHeaders,
      method: 'PATCH',
      payload: { data },
      url: `/v1/instrument-records/${recordId}`
    });
    expect(update.statusCode, update.body).toBe(expectedStatusCode);
  };

  const readData = async () => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'GET',
      url: `/v1/instrument-records/${recordId}`
    });
    expect(response.statusCode).toBe(200);
    return response.json<InstrumentRecord>().data;
  };

  beforeAll(async () => {
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: 'DataCapture2025_Test', username: 'admin' },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(200);
    adminHeaders = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };

    const { id: instrumentId } = await this.app.get(InstrumentsService).create({ bundle: INSTRUMENT_BUNDLE });
    const session = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { date: new Date(), groupId: null, subjectData: { id: `update-${randomUUID()}` }, type: 'IN_PERSON' },
      url: '/v1/sessions'
    });
    expect(session.statusCode, session.body).toBe(201);
    const { id: sessionId, subjectId } = session.json<Session>();

    const record = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { data: DATA, date: new Date(), instrumentId, sessionId, subjectId },
      url: '/v1/instrument-records'
    });
    expect(record.statusCode, record.body).toBe(201);
    recordId = record.json<InstrumentRecord>().id;
  });

  it('should update one field of a record and keep its date and set as they were stored', async () => {
    await updateData({ score: 2 });

    expect(await readData()).toStrictEqual({ ...DATA, score: 2 });
  });

  it.each([
    ['set', { reasons: { ...DATA.reasons, value: 5 } }],
    ['date', { visitDate: { ...DATA.visitDate, value: null } }]
  ])('should refuse a malformed %s as a bad request, rather than fail or store another value', async (_, data) => {
    await updateData(data, 400);
  });

  it('should replace a list with the one the update supplies, so entries can be corrected and removed', async () => {
    await updateData({ medications: [{ name: 'C' }] });

    expect(await readData()).toMatchObject({ medications: [{ name: 'C' }] });
  });
});
