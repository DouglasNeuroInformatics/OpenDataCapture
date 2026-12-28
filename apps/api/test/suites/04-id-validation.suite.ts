import { beforeAll, expect, it } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

const MALFORMED_ID = 'abc';

const UNKNOWN_ID = '000000000000000000000000';

type Route = { method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'; payload?: object; url: string };

/** Runs after `02-user-permissions`, whose setup created the administrator. */
export default defineSuite('id validation', function () {
  let adminHeaders: { authorization: string };

  const send = (route: Route) => {
    return this.app.inject({ headers: adminHeaders, ...route });
  };

  beforeAll(async () => {
    const response = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username: 'admin' },
      url: '/v1/auth/login'
    });
    expect(response.statusCode).toBe(200);
    adminHeaders = { authorization: `Bearer ${response.json<{ accessToken: string }>().accessToken}` };
  });

  const routesWithId = (id: string): Route[] => [
    { method: 'GET', url: `/v1/groups/${id}` },
    { method: 'PATCH', payload: { type: 'RESEARCH' }, url: `/v1/groups/${id}` },
    { method: 'PATCH', url: `/v1/groups/${id}/archive` },
    { method: 'PATCH', url: `/v1/groups/${id}/unarchive` },
    { method: 'GET', url: `/v1/users/${id}` },
    { method: 'PATCH', payload: { firstName: 'Renamed' }, url: `/v1/users/${id}` },
    { method: 'PATCH', url: `/v1/users/${id}/archive` },
    { method: 'PATCH', url: `/v1/users/${id}/unarchive` },
    { method: 'PUT', payload: { kind: 'custom', permissions: [] }, url: `/v1/users/${id}/permissions` },
    { method: 'DELETE', url: `/v1/instrument-repos/${id}` },
    { method: 'POST', url: `/v1/instrument-repos/${id}/sync` }
  ];

  const routesWithGroupId = (groupId: string): Route[] => [
    { method: 'GET', url: `/v1/users?groupId=${groupId}` },
    { method: 'GET', url: `/v1/sessions?groupId=${groupId}` },
    { method: 'GET', url: `/v1/subjects?groupId=${groupId}` },
    { method: 'GET', url: `/v1/assignments?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instruments/info?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instruments/bundle/any-instrument?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records/export?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records/linear-model?instrumentId=any-instrument&groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records/summary/by-instrument?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records/summary/by-series?groupId=${groupId}` },
    { method: 'GET', url: `/v1/instrument-records/summary/by-subject?groupId=${groupId}` },
    { method: 'GET', url: `/v1/summary?groupId=${groupId}` },
    { method: 'GET', url: `/v1/audit/logs?groupId=${groupId}` },
    { method: 'GET', url: `/v1/audit/logs?userId=${groupId}` }
  ];

  it.each(routesWithId(MALFORMED_ID))(
    'should answer 400 for a malformed id on $method $url, rather than a server error',
    async (route) => {
      expect((await send(route)).statusCode).toBe(400);
    }
  );

  it.each(routesWithGroupId(MALFORMED_ID))(
    'should answer 400 for a malformed groupId on $method $url, rather than a server error',
    async (route) => {
      expect((await send(route)).statusCode).toBe(400);
    }
  );

  it.each(routesWithId(UNKNOWN_ID))(
    'should answer 404 for a well-formed id that matches nothing on $method $url, rather than a server error',
    async (route) => {
      expect((await send(route)).statusCode).toBe(404);
    }
  );

  it.each(routesWithGroupId(UNKNOWN_ID).filter(({ url }) => url.includes('/users?')))(
    'should still answer 200 for a well-formed groupId that matches no group on $method $url',
    async (route) => {
      expect((await send(route)).statusCode).toBe(200);
    }
  );

  it('should still answer 200 when the groupId is left out, since it is optional', async () => {
    expect((await send({ method: 'GET', url: '/v1/users' })).statusCode).toBe(200);
  });
});
