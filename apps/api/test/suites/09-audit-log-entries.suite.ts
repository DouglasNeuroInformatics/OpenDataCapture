import { randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { AUDIT_LOGS_MAX_PAGE_SIZE } from '@opendatacapture/schemas/audit';
import type { $AuditLog, $AuditLogsPage, AuditedAction, AuditedEntity } from '@opendatacapture/schemas/audit';
import type { Group } from '@opendatacapture/schemas/group';
import type { InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { Session } from '@opendatacapture/schemas/session';
import type { User } from '@opendatacapture/schemas/user';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { GatewayService } from '@/gateway/gateway.service';
import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite, scoreFormBundle } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.90';

const INSTRUMENT_NAME = 'AUDIT_LOG_ENTRIES_SCORE';

type AuthHeaders = { authorization: string };

type RequestOptions = { method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'; payload?: object; url: string };

/** The entry among `entries` whose metadata names `value` under `key`, which is how an entry says what it acted on. */
function entryNaming(entries: $AuditLog[], key: string, value: string) {
  return entries.find(({ metadata }) => metadata?.[key] === value);
}

/**
 * The services' unit tests mock the audit logger, so what an admin change writes to the stored log,
 * and what the log route reads back from it, is asserted here against real rows. Runs after
 * `02-user-permissions`, whose setup created the administrator.
 */
export default defineSuite('audit log entries', function () {
  let adminHeaders: AuthHeaders;
  let instrumentId: string;

  const login = async (username: string): Promise<AuthHeaders> => {
    const response = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(response.statusCode).toBe(200);
    return { authorization: `Bearer ${response.json<{ accessToken: string }>().accessToken}` };
  };

  const request = async (headers: AuthHeaders, options: RequestOptions, expectedStatusCode: number) => {
    const response = await this.app.inject({ headers, ...options });
    expect(response.statusCode, response.body).toBe(expectedStatusCode);
    return response;
  };

  /** The newest entries for one action on one entity, as the audit log page and its download read them. */
  const findAuditLogs = async <TEntity extends AuditedEntity>({
    action,
    entity
  }: {
    action: AuditedAction<TEntity>;
    entity: TEntity;
  }): Promise<$AuditLog[]> => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'GET',
      query: { action, entity, limit: String(AUDIT_LOGS_MAX_PAGE_SIZE) },
      url: '/v1/audit/logs'
    });
    expect(response.statusCode).toBe(200);
    return response.json<$AuditLogsPage>().data;
  };

  const createUser = async (): Promise<User> => {
    const response = await request(
      adminHeaders,
      {
        method: 'POST',
        payload: {
          basePermissionLevel: 'GROUP_MANAGER',
          firstName: 'Audit',
          groupIds: [],
          lastName: 'User',
          password: PASSWORD,
          username: `audit-log-${randomUUID()}`
        },
        url: '/v1/users'
      },
      201
    );
    return response.json<User>();
  };

  /** Created after the suite's instrument, so the group is granted it. */
  const createGroup = async (): Promise<Group> => {
    const response = await request(
      adminHeaders,
      { method: 'POST', payload: { name: `Audit Log ${randomUUID()}`, type: 'RESEARCH' }, url: '/v1/groups' },
      201
    );
    return response.json<Group>();
  };

  /** An in-person session for a new subject, which enrols that subject in the group. */
  const createSession = async (groupId: string): Promise<Session> => {
    const response = await request(
      adminHeaders,
      {
        method: 'POST',
        payload: { date: new Date(), groupId, subjectData: { id: `audit-log-${randomUUID()}` }, type: 'IN_PERSON' },
        url: '/v1/sessions'
      },
      201
    );
    return response.json<Session>();
  };

  const createRecord = async (groupId: string, { id: sessionId, subjectId }: Session): Promise<InstrumentRecord> => {
    const response = await request(
      adminHeaders,
      {
        method: 'POST',
        payload: { data: { score: 1 }, date: new Date(), groupId, instrumentId, sessionId, subjectId },
        url: '/v1/instrument-records'
      },
      201
    );
    return response.json<InstrumentRecord>();
  };

  beforeAll(async () => {
    adminHeaders = await login('admin');
    instrumentId = (await this.app.get(InstrumentsService).create({ bundle: scoreFormBundle(INSTRUMENT_NAME) })).id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('users', () => {
    it('should record who created a user', async () => {
      const user = await createUser();

      const entries = await findAuditLogs({ action: 'CREATE', entity: 'USER' });
      expect(entryNaming(entries, 'targetUserId', user.id)?.user?.username).toBe('admin');
    });

    // `disabled` is sent as the admin form sends it, over a user created without it.
    it('should record which fields an update changed, and not their values', async () => {
      const user = await createUser();
      await request(
        adminHeaders,
        { method: 'PATCH', payload: { disabled: false, firstName: 'Renamed' }, url: `/v1/users/${user.id}` },
        200
      );

      const entry = entryNaming(await findAuditLogs({ action: 'UPDATE', entity: 'USER' }), 'targetUserId', user.id);
      expect(entry?.metadata?.fields).toBe('firstName');
      expect(JSON.stringify(entry)).not.toContain('Renamed');
    });

    it('should name a new password alone, not the token generation the same write replaces', async () => {
      const user = await createUser();
      await request(
        adminHeaders,
        { method: 'PATCH', payload: { password: `Audit-${randomUUID()}` }, url: `/v1/users/${user.id}` },
        200
      );

      const entry = entryNaming(await findAuditLogs({ action: 'UPDATE', entity: 'USER' }), 'targetUserId', user.id);
      expect(entry?.metadata?.fields).toBe('password');
    });

    it('should record a change to the permissions a user holds', async () => {
      const user = await createUser();
      await request(
        adminHeaders,
        {
          method: 'PUT',
          payload: { kind: 'custom', permissions: [{ action: 'read', groupId: null, subject: 'Subject' }] },
          url: `/v1/users/${user.id}/permissions`
        },
        200
      );

      const entry = entryNaming(await findAuditLogs({ action: 'UPDATE', entity: 'USER' }), 'targetUserId', user.id);
      expect(entry?.metadata?.fields).toBe('additionalPermissions');
    });

    // A group manager in no group holds no rule that lets them read themselves, which is the case
    // the self-update has to read its own row for regardless.
    it('should record a user updating their own account, as that user', async () => {
      const user = await createUser();
      const selfHeaders = await login(user.username);
      await request(
        selfHeaders,
        { method: 'PATCH', payload: { firstName: 'Renamed' }, url: `/v1/users/self-update/${user.id}` },
        200
      );

      const entry = entryNaming(await findAuditLogs({ action: 'UPDATE', entity: 'USER' }), 'targetUserId', user.id);
      expect(entry?.metadata?.fields).toBe('firstName');
      expect(entry?.user?.username).toBe(user.username);
    });

    it('should record archiving and unarchiving a user under their own actions', async () => {
      const user = await createUser();
      await request(adminHeaders, { method: 'PATCH', url: `/v1/users/${user.id}/archive` }, 200);
      await request(adminHeaders, { method: 'PATCH', url: `/v1/users/${user.id}/unarchive` }, 200);

      expect(
        entryNaming(await findAuditLogs({ action: 'ARCHIVE', entity: 'USER' }), 'targetUserId', user.id)
      ).toBeDefined();
      expect(
        entryNaming(await findAuditLogs({ action: 'UNARCHIVE', entity: 'USER' }), 'targetUserId', user.id)
      ).toBeDefined();
    });
  });

  describe('assignments', () => {
    it('should record each deleted assignment in its group', async () => {
      const gatewayService = this.app.get(GatewayService);
      vi.spyOn(gatewayService, 'createRemoteAssignment').mockResolvedValue({ success: true });
      vi.spyOn(gatewayService, 'deleteRemoteAssignment').mockResolvedValue({ success: true });
      const group = await createGroup();
      const { subjectId } = await createSession(group.id);
      const created = await request(
        adminHeaders,
        {
          method: 'POST',
          payload: { expiresAt: new Date(Date.now() + 86_400_000), groupId: group.id, instrumentId, subjectId },
          url: '/v1/assignments'
        },
        201
      );
      const { id } = created.json<{ id: string }>();
      await request(adminHeaders, { method: 'POST', payload: { ids: [id] }, url: '/v1/assignments/bulk/delete' }, 200);

      const entries = await findAuditLogs({ action: 'DELETE', entity: 'ASSIGNMENT' });
      expect(entryNaming(entries, 'assignmentId', id)?.group?.name).toBe(group.name);
    });
  });

  describe('series', () => {
    // Stored directly: `POST /v1/instruments/series` checks the new title against every stored
    // instrument, and earlier suites store placeholder bundles it cannot read.
    it('should record who deleted a series, in the group that owned it', async () => {
      const group = await createGroup();
      const title = `Audited Series ${randomUUID()}`;
      const series = await this.app.get<RuntimePrismaClient>(PRISMA_CLIENT_TOKEN).instrument.create({
        data: {
          bundle: `(async () => ({
            __runtimeVersion: 1,
            content: [{ edition: 1, name: ${JSON.stringify(INSTRUMENT_NAME)} }],
            details: { description: 'A series', license: 'Apache-2.0', title: ${JSON.stringify(title)} },
            kind: 'SERIES',
            language: 'en',
            tags: []
          }))()`,
          groupIds: [group.id],
          id: `audit-log-series-${randomUUID()}`,
          seriesGroupId: group.id
        }
      });
      await request(adminHeaders, { method: 'DELETE', url: `/v1/instruments/${series.id}` }, 200);

      const entry = entryNaming(
        await findAuditLogs({ action: 'DELETE', entity: 'INSTRUMENT' }),
        'instrumentId',
        series.id
      );
      expect(entry?.metadata?.title).toBe(title);
      expect(entry?.group?.name).toBe(group.name);
    });
  });

  describe('subjects', () => {
    it('should record a forced delete once, with the number of records it removed', async () => {
      const group = await createGroup();
      const session = await createSession(group.id);
      await createRecord(group.id, session);
      await createRecord(group.id, session);
      await request(
        adminHeaders,
        { method: 'DELETE', url: `/v1/subjects/${encodeURIComponent(session.subjectId)}?force=true` },
        200
      );

      const entries = await findAuditLogs({ action: 'DELETE', entity: 'SUBJECT' });
      const matching = entries.filter(({ metadata }) => metadata?.subjectId === session.subjectId);
      expect(matching).toHaveLength(1);
      expect(matching[0]?.metadata).toMatchObject({ force: 'true', recordCount: '2' });
    });
  });

  describe('records', () => {
    it('should record which data fields an update changed, and none of their values', async () => {
      const group = await createGroup();
      const record = await createRecord(group.id, await createSession(group.id));
      await request(
        adminHeaders,
        { method: 'PATCH', payload: { data: { score: 2 } }, url: `/v1/instrument-records/${record.id}` },
        200
      );

      const entry = entryNaming(
        await findAuditLogs({ action: 'UPDATE', entity: 'INSTRUMENT_RECORD' }),
        'recordId',
        record.id
      );
      expect(entry?.metadata).toStrictEqual({ fields: 'score', recordId: record.id });
      expect(entry?.group?.name).toBe(group.name);
    });

    it('should record who deleted a record, in its group', async () => {
      const group = await createGroup();
      const session = await createSession(group.id);
      const record = await createRecord(group.id, session);
      await request(adminHeaders, { method: 'DELETE', url: `/v1/instrument-records/${record.id}` }, 204);

      const entry = entryNaming(
        await findAuditLogs({ action: 'DELETE', entity: 'INSTRUMENT_RECORD' }),
        'recordId',
        record.id
      );
      expect(entry?.metadata?.subjectId).toBe(session.subjectId);
      expect(entry?.group?.name).toBe(group.name);
    });
  });

  describe('groups', () => {
    it('should record who created a group, in that group', async () => {
      const group = await createGroup();

      const entries = await findAuditLogs({ action: 'CREATE', entity: 'GROUP' });
      expect(entries.find((entry) => entry.group?.name === group.name)?.user?.username).toBe('admin');
    });

    it('should record which fields a group update changed', async () => {
      const group = await createGroup();
      const payload = { type: 'CLINICAL' };
      await request(adminHeaders, { method: 'PATCH', payload, url: `/v1/groups/${group.id}` }, 200);

      const entries = await findAuditLogs({ action: 'UPDATE', entity: 'GROUP' });
      const groupEntries = entries.filter((entry) => entry.group?.name === group.name);
      expect(groupEntries.map(({ metadata }) => metadata?.fields)).toEqual(['type']);
    });
  });
});
