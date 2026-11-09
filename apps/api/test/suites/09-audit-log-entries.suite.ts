import { randomUUID } from 'node:crypto';

import { AUDIT_LOGS_MAX_PAGE_SIZE } from '@opendatacapture/schemas/audit';
import type { $AuditLog, $AuditLogsPage, AuditedAction, AuditedEntity } from '@opendatacapture/schemas/audit';
import type { User } from '@opendatacapture/schemas/user';
import { beforeAll, describe, expect, it } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.90';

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

  beforeAll(async () => {
    adminHeaders = await login('admin');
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
});
