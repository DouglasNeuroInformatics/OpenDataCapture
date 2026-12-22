import { randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { EmailDeliveryResult } from '@opendatacapture/schemas/mail';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { GatewayService } from '@/gateway/gateway.service';

import { defineSuite } from '../helpers';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.110';

const LAST_INSTANT_OF_JANUARY_15_IN_TORONTO = '2100-01-16T04:59:59.999Z';

export default defineSuite('assignment expiry', function () {
  let prisma: RuntimePrismaClient;
  let adminHeaders: { authorization: string };
  let groupId: string;
  let instrumentId: string;
  let subjectId: string;
  let createRemoteAssignment: MockInstance<GatewayService['createRemoteAssignment']>;

  const createAssignment = (expiry: { expiresAt: string; expiryTimeZone?: string }) => {
    return this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { ...expiry, groupId, instrumentId, subjectId },
      url: '/v1/assignments'
    });
  };

  beforeAll(async () => {
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: 'DataCapture2025_Test', username: 'admin' },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(200);
    adminHeaders = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
    const group = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { name: 'Assignment Expiry', type: 'RESEARCH' },
      url: '/v1/groups'
    });
    expect(group.statusCode).toBe(201);
    groupId = group.json<{ id: string }>().id;
    instrumentId = (
      await prisma.instrument.create({
        data: { bundle: '{}', groupIds: [groupId], id: `expiry-${randomUUID()}` }
      })
    ).id;
    await prisma.group.update({ data: { accessibleInstrumentIds: [instrumentId] }, where: { id: groupId } });
    subjectId = (await prisma.subject.create({ data: { groupIds: [groupId], id: `expiry-${randomUUID()}` } })).id;
  });

  beforeEach(() => {
    createRemoteAssignment = vi
      .spyOn(this.app.get(GatewayService), 'createRemoteAssignment')
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should keep the time zone the expiry was picked in, and email the day picked there', async () => {
    const created = await createAssignment({
      expiresAt: LAST_INSTANT_OF_JANUARY_15_IN_TORONTO,
      expiryTimeZone: 'America/Toronto'
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toMatchObject({
      expiresAt: LAST_INSTANT_OF_JANUARY_15_IN_TORONTO,
      expiryTimeZone: 'America/Toronto'
    });
    expect(createRemoteAssignment.mock.lastCall?.[0]).toMatchObject({ expiryTimeZone: 'America/Toronto' });

    const email = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { language: 'en', recipient: 'participant@example.org' },
      url: `/v1/assignments/${created.json<{ id: string }>().id}/email`
    });
    expect(email.statusCode, email.body).toBe(201);
    expect(email.json<EmailDeliveryResult>().message).toContain('January 15, 2100 at 11:59 PM EST');
  });

  it('should keep the exact instant sent by a client that names no time zone', async () => {
    const expiresAt = '2100-01-15T14:30:15.250Z';
    const response = await createAssignment({ expiresAt });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({ expiresAt, expiryTimeZone: null });
  });

  it('should refuse an abbreviated time zone, and create nothing', async () => {
    const countAssignments = () => prisma.assignment.count({ where: { subjectId } });
    const before = await countAssignments();
    const response = await createAssignment({
      expiresAt: LAST_INSTANT_OF_JANUARY_15_IN_TORONTO,
      expiryTimeZone: 'EST'
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain('expiryTimeZone');
    expect(await countAssignments()).toBe(before);
    expect(createRemoteAssignment).not.toHaveBeenCalled();
  });
});
