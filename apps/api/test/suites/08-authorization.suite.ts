import { randomBytes, randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import type { Group } from '@opendatacapture/schemas/group';
import type { InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { Session } from '@opendatacapture/schemas/session';
import type { User } from '@opendatacapture/schemas/user';
import { encodeScopedSubjectId } from '@opendatacapture/subject-utils';
import { beforeAll, describe, expect, it } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';

import { defineSuite, scoreFormBundle } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

/**
 * Every login here comes from this one address rather than inject's default. The throttler allows 50
 * logins a minute per client, and the suites before this one already spend much of that on the
 * default address within the same minute.
 */
const LOGIN_ADDRESS = '192.0.2.80';

const INSTRUMENT_NAME = 'AUTHORIZATION_SCORE';

type AuthHeaders = { authorization: string };

type BasePermissionLevel = 'ADMIN' | 'GROUP_MANAGER' | 'STANDARD';

type RequestOptions = { method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'; payload?: object; url: string };

/** A series over the suite's form, as a bundle; a series names its items and holds no schema of its own. */
function seriesBundle(title: string) {
  return `(async () => ({
    __runtimeVersion: 1,
    content: [{ edition: 1, name: ${JSON.stringify(INSTRUMENT_NAME)} }, { edition: 1, name: ${JSON.stringify(INSTRUMENT_NAME)} }],
    details: { description: 'A series', license: 'Apache-2.0', title: ${JSON.stringify(title)} },
    kind: 'SERIES',
    language: 'en',
    tags: []
  }))()`;
}

/**
 * Row-level scoping is not observable in the api's unit tests, whose models are mocked, so what each
 * role may reach is asserted here against real rows. Runs after `02-user-permissions`, whose setup
 * created the administrator.
 */
export default defineSuite('authorization', function () {
  let prisma: RuntimePrismaClient;
  let adminHeaders: AuthHeaders;
  let instrumentId: string;
  /** The group the managers and standard users below belong to. */
  let ownGroup: Group;
  let foreignGroup: Group;
  let manager: User;
  let managerHeaders: AuthHeaders;
  let standard: User;
  let standardHeaders: AuthHeaders;
  /** A user of the foreign group, whom no one in the own group may read. */
  let outsider: User;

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

  const request = (headers: AuthHeaders, options: RequestOptions) => this.app.inject({ headers, ...options });

  let clientCount = 0;
  /** A request from a client of its own, for cases that send more in a second than the throttler allows one. */
  const requestAsNewClient = (headers: AuthHeaders, options: RequestOptions) => {
    clientCount += 1;
    return this.app.inject({ headers, remoteAddress: `198.51.100.${clientCount}`, ...options });
  };

  /** The reduced token the playground uploads with, minted from an administrator's login token. */
  const mintInstrumentToken = async (): Promise<AuthHeaders> => {
    const response = await request(adminHeaders, { method: 'GET', url: '/v1/auth/create-instrument-token' });
    expect(response.statusCode).toBe(200);
    return { authorization: `Bearer ${response.json<{ accessToken: string }>().accessToken}` };
  };

  const createGroup = async (): Promise<Group> => {
    const response = await request(adminHeaders, {
      method: 'POST',
      payload: { name: `Authorization ${randomUUID()}`, type: 'CLINICAL' },
      url: '/v1/groups'
    });
    expect(response.statusCode).toBe(201);
    const group = response.json<Group>();
    const granted = await request(adminHeaders, {
      method: 'PATCH',
      payload: { accessibleInstrumentIds: [instrumentId], expectedUpdatedAt: group.updatedAt },
      url: `/v1/groups/${group.id}`
    });
    expect(granted.statusCode).toBe(200);
    return group;
  };

  const createUser = async (
    basePermissionLevel: BasePermissionLevel | null,
    groupIds: string[],
    overrides: { mustResetPassword?: boolean } = {}
  ): Promise<User> => {
    const response = await request(adminHeaders, {
      method: 'POST',
      payload: {
        basePermissionLevel,
        firstName: 'Authorization',
        groupIds,
        lastName: 'User',
        password: PASSWORD,
        username: `authorization-${randomUUID()}`,
        ...overrides
      },
      url: '/v1/users'
    });
    expect(response.statusCode).toBe(201);
    return response.json<User>();
  };

  const setPermissions = async (userId: string, permissions: object[]) => {
    const response = await request(adminHeaders, {
      method: 'PUT',
      payload: { kind: 'custom', permissions },
      url: `/v1/users/${userId}/permissions`
    });
    expect(response.statusCode).toBe(200);
  };

  /** Records for one subject per id, uploaded into the group as an administrator. */
  const uploadRecords = async (groupId: string, subjectIds: string[]) => {
    const response = await request(adminHeaders, {
      method: 'POST',
      payload: {
        groupId,
        instrumentId,
        records: subjectIds.map((subjectId) => ({ data: { score: 1 }, date: new Date(), subjectId }))
      },
      url: '/v1/instrument-records/upload'
    });
    expect(response.statusCode).toBe(201);
  };

  /** An in-person session for a new subject, which enrols that subject in the group. */
  const createSession = async (groupId: string): Promise<Session> => {
    const session = await request(adminHeaders, {
      method: 'POST',
      payload: { date: new Date(), groupId, subjectData: { id: `authorization-${randomUUID()}` }, type: 'IN_PERSON' },
      url: '/v1/sessions'
    });
    expect(session.statusCode).toBe(201);
    return session.json<Session>();
  };

  /** A record for a new subject in the group, written the way a completed instrument is. */
  const createRecord = async (groupId: string): Promise<InstrumentRecord> => {
    const { id: sessionId, subjectId } = await createSession(groupId);
    const record = await request(adminHeaders, {
      method: 'POST',
      payload: { data: { score: 1 }, date: new Date(), groupId, instrumentId, sessionId, subjectId },
      url: '/v1/instrument-records'
    });
    expect(record.statusCode).toBe(201);
    return record.json<InstrumentRecord>();
  };

  /** A subject enrolled in the group, holding no records. */
  const createSubject = async (groupId: string): Promise<string> => {
    return (await createSession(groupId)).subjectId;
  };

  /**
   * A series owned by the group, stored directly: `POST /v1/instruments/series` checks the new title
   * against every stored instrument, and earlier suites store placeholder bundles it cannot read.
   */
  const createSeries = async (groupId: string): Promise<string> => {
    const series = await prisma.instrument.create({
      data: {
        bundle: seriesBundle(`Series ${randomUUID()}`),
        groupIds: [groupId],
        id: `authorization-series-${randomUUID()}`,
        seriesGroupId: groupId
      }
    });
    return series.id;
  };

  const readUsernames = async (headers: AuthHeaders): Promise<string[]> => {
    const response = await request(headers, { method: 'GET', url: '/v1/users' });
    expect(response.statusCode).toBe(200);
    return response.json<User[]>().map(({ username }) => username);
  };

  beforeAll(async () => {
    prisma = this.app.get(PRISMA_CLIENT_TOKEN);
    adminHeaders = await login('admin');
    // Through the upload route the playground uses, with the token it uses; the token tests below
    // re-post this bundle.
    const created = await request(await mintInstrumentToken(), {
      method: 'POST',
      payload: { bundle: scoreFormBundle(INSTRUMENT_NAME, { measured: true }) },
      url: '/v1/instruments'
    });
    expect(created.statusCode).toBe(201);
    instrumentId = created.json<{ id: string }>().id;
    ownGroup = await createGroup();
    foreignGroup = await createGroup();
    manager = await createUser('GROUP_MANAGER', [ownGroup.id]);
    standard = await createUser('STANDARD', [ownGroup.id]);
    outsider = await createUser('GROUP_MANAGER', [foreignGroup.id]);
    managerHeaders = await login(manager.username);
    standardHeaders = await login(standard.username);
  });

  // The sidebar hiding an admin link is cosmetic: a non-admin who navigates to an admin screen
  // directly gets the real screen (#1470). What makes that harmless is the api refusing every request
  // those screens fire, each gated on an action no non-admin base level grants.
  describe('privileged requests from the admin screens', () => {
    it('should let an administrator change the instance time zone for all users', async () => {
      for (const displayTimeZone of ['local', 'UTC']) {
        const saved = await request(adminHeaders, { method: 'PATCH', payload: { displayTimeZone }, url: '/v1/setup' });
        expect(saved.statusCode).toBe(200);
        const setup = await this.app.inject({ method: 'GET', url: '/v1/setup' });
        expect(setup.json()).toMatchObject({ displayTimeZone });
      }
    });

    let target: { groupId: string; userId: string };

    beforeAll(async () => {
      const group = await createGroup();
      target = { groupId: group.id, userId: (await createUser('GROUP_MANAGER', [group.id])).id };
    });

    const privilegedRequests = (): { options: RequestOptions; what: string }[] => [
      {
        options: {
          method: 'POST',
          payload: {
            basePermissionLevel: 'ADMIN',
            firstName: 'Escalation',
            groupIds: [],
            lastName: 'Probe',
            password: PASSWORD,
            username: `escalation-${randomUUID()}`
          },
          url: '/v1/users'
        },
        what: 'create an administrator'
      },
      {
        options: { method: 'PATCH', payload: { basePermissionLevel: 'ADMIN' }, url: `/v1/users/${target.userId}` },
        what: "raise another user's permission level"
      },
      { options: { method: 'PATCH', url: `/v1/users/${target.userId}/archive` }, what: 'archive a user' },
      {
        // Gated on `manage all` rather than `update User`: an `update User` grant is one of the things
        // this route hands out, so holding one must not be enough to reach it.
        options: {
          method: 'PUT',
          payload: { kind: 'custom', permissions: [{ action: 'manage', groupId: null, subject: 'all' }] },
          url: `/v1/users/${target.userId}/permissions`
        },
        what: 'grant another user a permission'
      },
      {
        // The value sent is the seeded one, so were this ever to succeed it would change nothing.
        options: { method: 'PATCH', payload: { isExperimentalFeaturesEnabled: false }, url: '/v1/setup' },
        what: 'change instance-wide settings'
      },
      {
        // `POST /v1/groups` used to be declared `create Group`, which every group manager passes: the
        // guard sees the subject type, and their `manage Group` rule's condition is invisible to it.
        options: {
          method: 'POST',
          payload: { name: `Escalation ${randomUUID()}`, type: 'CLINICAL' },
          url: '/v1/groups'
        },
        what: 'create a group'
      },
      { options: { method: 'PATCH', url: `/v1/groups/${target.groupId}/archive` }, what: 'archive a group' },
      { options: { method: 'PATCH', url: `/v1/groups/${target.groupId}/unarchive` }, what: 'unarchive a group' },
      {
        options: {
          method: 'POST',
          payload: { url: 'https://github.com/example/example' },
          url: '/v1/instrument-repos'
        },
        what: 'import an instrument repository'
      },
      { options: { method: 'GET', url: '/v1/audit/logs' }, what: 'read the audit log' },
      {
        // The response omits the password, but the host, username and sender address are still the
        // institution's outbound mail identity.
        options: { method: 'GET', url: '/v1/mail/settings' },
        what: 'read the mail configuration'
      },
      {
        options: {
          method: 'PATCH',
          payload: { newUserEmailTemplate: { body: {}, subject: {} } },
          url: '/v1/mail/settings'
        },
        what: 'rewrite the mail configuration or templates'
      },
      {
        // The one request that opens an outbound SMTP connection to a caller-supplied host using the
        // stored credential.
        options: { method: 'POST', payload: {}, url: '/v1/mail/test' },
        what: 'probe a mail server with the stored credential'
      }
    ];

    it.each(['GROUP_MANAGER', 'STANDARD'] as const)(
      'should refuse every privileged request a %s user could fire from an admin screen',
      async (role) => {
        const headers = role === 'GROUP_MANAGER' ? managerHeaders : standardHeaders;
        for (const { options, what } of privilegedRequests()) {
          const response = await request(headers, options);
          expect.soft(response.statusCode, `a ${role} user must not be able to ${what}`).toBe(403);
        }
      }
    );
  });

  // `GET /v1/instruments/info` is gated on `read Instrument`, which a standard user holds, but
  // resolving `subjectId` reads instrument records, which they do not. Scoping that lookup to the
  // caller must answer with an empty list rather than failing the request.
  it.each(['GROUP_MANAGER', 'STANDARD'] as const)(
    'should answer the subject-filtered instrument list for a %s user rather than erroring',
    async (role) => {
      const response = await request(role === 'GROUP_MANAGER' ? managerHeaders : standardHeaders, {
        method: 'GET',
        url: '/v1/instruments/info?subjectId=any-subject'
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual([]);
    }
  );

  // The playground uploads a bundle with a token minted by `GET /auth/create-instrument-token`, and
  // that token is the only non-interactive caller of `POST /instruments`, which is how #1392 severed
  // the two: the route moved to `manage Instrument` while the token still carried `create`.
  describe('granular instrument token', () => {
    it('should be accepted by the instrument upload, which interprets the bundle before refusing a duplicate', async () => {
      const response = await request(await mintInstrumentToken(), {
        method: 'POST',
        payload: { bundle: scoreFormBundle(INSTRUMENT_NAME, { measured: true }) },
        url: '/v1/instruments'
      });
      expect(response.statusCode).toBe(409);
    });

    it('should not mint its successor, so it expires an hour after it was issued', async () => {
      const response = await request(await mintInstrumentToken(), {
        method: 'GET',
        url: '/v1/auth/create-instrument-token'
      });
      expect(response.statusCode).toBe(403);
    });

    // The token's `manage Instrument` satisfies this route's `delete Instrument` with no group
    // condition, so a guard that admitted it would answer 404 for an id that exists in no group.
    it('should be refused on a route its permissions satisfy other than the upload', async () => {
      const response = await request(await mintInstrumentToken(), {
        method: 'DELETE',
        url: `/v1/instruments/${'0'.repeat(24)}`
      });
      expect(response.statusCode).toBe(403);
    });
  });

  // A group manager holds `manage Group` for their own groups, and `@RouteAccess` sees only the
  // subject type, so the guard lets this through and the row scoping in `GroupsService` is the whole
  // check. Asserted by effect rather than by status code for that reason.
  it('should not let a group manager change a group they do not belong to', async () => {
    const response = await request(managerHeaders, {
      method: 'PATCH',
      payload: { settings: { minimumAge: 99 } },
      url: `/v1/groups/${foreignGroup.id}`
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    const group = await request(adminHeaders, { method: 'GET', url: `/v1/groups/${foreignGroup.id}` });
    expect(group.json<Group>().settings).toStrictEqual(foreignGroup.settings);
  });

  it('should not let even an administrator rename a group, since its custom subject ids contain its name', async () => {
    const response = await request(adminHeaders, {
      method: 'PATCH',
      payload: { name: `Renamed ${randomUUID()}` },
      url: `/v1/groups/${ownGroup.id}`
    });
    expect(response.statusCode).toBe(400);
    const group = await request(adminHeaders, { method: 'GET', url: `/v1/groups/${ownGroup.id}` });
    expect(group.json<Group>().name).toBe(ownGroup.name);
  });

  // `create Assignment` is satisfied at the guard by a group manager's rule for their own groups, so
  // the service alone decides which group an assignment is filed under.
  it('should not let a group manager file an assignment under a group they do not belong to', async () => {
    const subjectId = await createSubject(foreignGroup.id);
    const response = await request(managerHeaders, {
      method: 'POST',
      payload: { expiresAt: new Date(Date.now() + 86_400_000), groupId: foreignGroup.id, instrumentId, subjectId },
      url: '/v1/assignments'
    });
    expect(response.statusCode).toBe(404);
    const assignments = await request(adminHeaders, { method: 'GET', url: `/v1/assignments?subjectId=${subjectId}` });
    expect(assignments.json()).toStrictEqual([]);
  });

  // The web client exports only the current group and then keeps only the subjects its table lists,
  // so no screen can show whether the api itself leaves another group's records out. Both records
  // belong to one subject enrolled in both groups, so only each record's own group separates them.
  // The body is msgpack, whose entries carry their record's group id as a plain string, so its bytes
  // are searched.
  it("should leave another group's records out of a group manager's export, even of a subject enrolled in both groups", async () => {
    const exportingGroup = await createGroup();
    const headers = await login((await createUser('GROUP_MANAGER', [exportingGroup.id])).username);
    const sharedSubjectId = `authorization-shared-${randomUUID()}`;
    await uploadRecords(exportingGroup.id, [sharedSubjectId]);
    await uploadRecords(foreignGroup.id, [sharedSubjectId]);

    const response = await request(headers, { method: 'GET', url: '/v1/instrument-records/export' });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload.includes(exportingGroup.id)).toBe(true);
    expect(response.rawPayload.includes(foreignGroup.id)).toBe(false);
  });

  // The datahub's instrument hub reads these endpoints with no `groupId`, so each decides on its own
  // what the caller may see. The manager here belongs to a group holding no records at all, so
  // anything the summaries name came from another group. The series summary counts only records
  // collected as part of a series, so the other group holds one of those as well as plain records.
  it.each(['by-instrument', 'by-series', 'by-subject'])(
    "should leave another group's records out of the %s datahub summary a group manager reads",
    async (summary) => {
      await uploadRecords(foreignGroup.id, [`authorization-hub-${randomUUID()}`]);
      const seriesRecord = await createRecord(foreignGroup.id);
      await prisma.instrumentRecord.update({
        data: { seriesInstrumentId: await createSeries(foreignGroup.id) },
        where: { id: seriesRecord.id }
      });
      const emptyGroup = await createGroup();
      const headers = await login((await createUser('GROUP_MANAGER', [emptyGroup.id])).username);

      const response = await request(headers, { method: 'GET', url: `/v1/instrument-records/summary/${summary}` });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual([]);
    }
  );

  describe('series records', () => {
    const readSeriesRecords = (seriesInstrumentId: string) => {
      return request(managerHeaders, {
        method: 'GET',
        url: `/v1/instrument-records?seriesInstrumentId=${seriesInstrumentId}`
      });
    };

    // `read Instrument` carries no group condition, so the ability cannot confine this lookup on its
    // own: before the caller's groups narrowed it, a series another group owns answered 200 with an
    // empty list where an unknown id answers 404, so the status alone reported that the series is real.
    it("should answer for another group's series exactly as for one that does not exist", async () => {
      const foreign = await readSeriesRecords(await createSeries(foreignGroup.id));
      const absent = await readSeriesRecords('0'.repeat(24));
      expect(foreign.statusCode).toBe(absent.statusCode);
      expect(foreign.statusCode).toBe(404);
    });

    // Or the narrowing above would have closed the leak by breaking the hub it exists to serve.
    it("should answer for a series the caller's own group owns", async () => {
      const response = await readSeriesRecords(await createSeries(ownGroup.id));
      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual([]);
    });
  });

  // `/admin/users` renders a populated table for a non-admin, which is only acceptable because the
  // rows it can read are the ones they may already see elsewhere in the app.
  describe('GET /v1/users', () => {
    it('should scope the list a group manager reads to their own group', async () => {
      const usernames = await readUsernames(managerHeaders);
      expect(usernames).toContain(standard.username);
      expect(usernames).not.toContain(outsider.username);
    });

    it('should limit the list a standard user reads to their own account', async () => {
      expect(await readUsernames(standardHeaders)).toStrictEqual([standard.username]);
    });

    it('should confine a granted read to the group it names, where an unscoped one reads every group', async () => {
      const grantee = await createUser('STANDARD', [ownGroup.id]);

      // Permissions are signed into the token at login, so every grant needs a fresh one.
      await setPermissions(grantee.id, [{ action: 'read', groupId: ownGroup.id, subject: 'User' }]);
      const scoped = await readUsernames(await login(grantee.username));
      expect(scoped).toContain(manager.username);
      expect(scoped).not.toContain(outsider.username);

      await setPermissions(grantee.id, [{ action: 'read', groupId: null, subject: 'User' }]);
      expect(await readUsernames(await login(grantee.username))).toContain(outsider.username);
    });
  });

  // A grant is the only way a non-admin reaches `PATCH /instrument-records/:id`, since no base level
  // below admin holds `update` or `delete` on records.
  describe('PATCH /v1/instrument-records/:id with an update grant', () => {
    let editorHeaders: AuthHeaders;

    const patchRecord = (id: string, data: object) => {
      return request(editorHeaders, { method: 'PATCH', payload: { data }, url: `/v1/instrument-records/${id}` });
    };

    beforeAll(async () => {
      const editor = await createUser('STANDARD', [ownGroup.id]);
      await setPermissions(editor.id, [{ action: 'update', groupId: ownGroup.id, subject: 'InstrumentRecord' }]);
      editorHeaders = await login(editor.username);
    });

    // The write used to be scoped by the caller's `delete` rules rather than the `update` rules the
    // route is gated on, so a holder of `update` alone passed the guard and had every write refused.
    it('should let the holder edit a record in the group the grant names, without holding delete', async () => {
      const record = await createRecord(ownGroup.id);

      const response = await patchRecord(record.id, { score: 3 });

      expect(response.statusCode).toBe(200);
      const stored = await request(adminHeaders, { method: 'GET', url: `/v1/instrument-records/${record.id}` });
      expect(stored.json<InstrumentRecord>().data).toStrictEqual({ score: 3 });
    });

    // The lookup the payload is merged into is scoped as well. Before it was, an invalid payload for
    // another group's record answered 400 where an unknown id answers 404, which reported the id real.
    it('should answer an edit to a record outside the grant exactly as for one that does not exist', async () => {
      const record = await createRecord(foreignGroup.id);
      const invalid = { score: 'not a number' };

      const foreign = await patchRecord(record.id, invalid);
      const absent = await patchRecord('0'.repeat(24), invalid);

      expect(foreign.statusCode).toBe(absent.statusCode);
      expect(foreign.statusCode).toBe(404);
    });
  });

  // The import route answers with the rows it wrote, and used to find them by re-querying the
  // instrument with the request's optional `groupId` as the only filter, so omitting it returned every
  // group's records for that instrument to the lowest role, which holds no `read InstrumentRecord`.
  it('should answer an upload with only the records it wrote, never those of another group', async () => {
    await uploadRecords(foreignGroup.id, [`authorization-foreign-${randomUUID()}`]);
    const ownSubjectId = `authorization-own-${randomUUID()}`;

    const response = await request(standardHeaders, {
      method: 'POST',
      payload: { instrumentId, records: [{ data: { score: 1 }, date: new Date(), subjectId: ownSubjectId }] },
      url: '/v1/instrument-records/upload'
    });

    expect(response.statusCode).toBe(201);
    expect(response.json<InstrumentRecord[]>().map(({ subjectId }) => subjectId)).toStrictEqual([ownSubjectId]);
  });

  // The check tells its caller whether a row with exactly these values is stored, so a caller who
  // could ask about rows they cannot read would learn those rows by guessing their values.
  describe('POST /v1/instrument-records/upload/duplicates', () => {
    const date = new Date('2024-12-04T00:00:00.000Z');

    /** Stores one record for a new subject in the group, and returns the row an upload would repeat it with. */
    const storeRow = async (groupId: string) => {
      const row = { data: { score: 1 }, date, subjectId: `authorization-duplicate-${randomUUID()}` };
      const response = await request(adminHeaders, {
        method: 'POST',
        payload: { groupId, instrumentId, records: [row] },
        url: '/v1/instrument-records/upload'
      });
      expect(response.statusCode).toBe(201);
      return row;
    };

    const findDuplicates = (headers: AuthHeaders, groupId: string, row: object) => {
      return request(headers, {
        method: 'POST',
        payload: { groupId, instrumentId, records: [row] },
        url: '/v1/instrument-records/upload/duplicates'
      });
    };

    it("should find a row the caller's group already holds", async () => {
      const row = await storeRow(ownGroup.id);

      const response = await findDuplicates(managerHeaders, ownGroup.id, row);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toStrictEqual({ existingRowIndexes: [0] });
    });

    // A group manager's read rule is conditioned on their groups, so it passes the guard's subject-type
    // check for any group; an empty list would read as "no duplicates".
    it('should answer that nothing was compared for a group whose records the caller cannot read', async () => {
      const row = await storeRow(foreignGroup.id);

      const managerResponse = await findDuplicates(managerHeaders, foreignGroup.id, row);
      const adminResponse = await findDuplicates(adminHeaders, foreignGroup.id, row);

      expect(managerResponse.json()).toStrictEqual({ existingRowIndexes: null });
      expect(adminResponse.json()).toStrictEqual({ existingRowIndexes: [0] });
    });

    it('should refuse a standard user, who holds no read on records', async () => {
      const row = await storeRow(ownGroup.id);

      const response = await findDuplicates(standardHeaders, ownGroup.id, row);

      expect(response.statusCode).toBe(403);
    });
  });

  // Both routes enrol the subject they name in the session's group, and find it among every group's
  // subjects. An id derived from what identifies a person is meant to do that from any group, while a
  // custom id belongs to one group, so it must not hand that group's subject to another.
  describe('the subject id of a new session', () => {
    const startSession = (headers: AuthHeaders, groupId: null | string, subjectId: string) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: { date: new Date(), groupId, subjectData: { id: subjectId }, type: 'IN_PERSON' },
        url: '/v1/sessions'
      });
    };

    const uploadRows = (headers: AuthHeaders, groupId: null | string, ...subjectIds: string[]) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: {
          groupId: groupId ?? undefined,
          instrumentId,
          records: subjectIds.map((subjectId) => ({ data: { score: 1 }, date: new Date(), subjectId }))
        },
        url: '/v1/instrument-records/upload'
      });
    };

    /** A new custom id, scoped to the group the way the web app scopes one. */
    const customId = (group: Pick<Group, 'name'>) => {
      return encodeScopedSubjectId(randomUUID(), { groupName: group.name });
    };

    const storeSubject = async (groupId: null | string, id: string) => {
      const response = await startSession(adminHeaders, groupId, id);
      expect(response.statusCode).toBe(201);
      return id;
    };

    const findGroupIds = async (id: string) => {
      return (await prisma.subject.findUnique({ select: { groupIds: true }, where: { id } }))?.groupIds;
    };

    describe.each([
      { route: 'POST /v1/sessions', submit: startSession },
      { route: 'POST /v1/instrument-records/upload', submit: uploadRows }
    ])('$route', ({ submit }) => {
      it.each(['their own group', 'no group'])(
        "should refuse another group's custom id for a session in %s, writing nothing and naming nothing",
        async (destination) => {
          const subjectId = await storeSubject(foreignGroup.id, customId(foreignGroup));

          const response = await submit(standardHeaders, destination === 'no group' ? null : ownGroup.id, subjectId);

          expect(response.json()).toStrictEqual({
            error: 'Conflict',
            message: 'A custom ID in this request is not available',
            statusCode: 409
          });
          await expect(findGroupIds(subjectId)).resolves.toStrictEqual([foreignGroup.id]);
          await expect(prisma.session.count({ where: { subjectId } })).resolves.toBe(1);
        }
      );

      it("should link another group's subject to the caller's group by an id derived from their identity", async () => {
        const subjectId = await storeSubject(foreignGroup.id, randomBytes(32).toString('hex'));

        const response = await submit(standardHeaders, ownGroup.id, subjectId);

        expect(response.statusCode).toBe(201);
        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([foreignGroup.id, ownGroup.id]);
      });

      it("should accept a new custom id, and then the same one again from the group's own users", async () => {
        const subjectId = customId(ownGroup);

        expect((await submit(standardHeaders, ownGroup.id, subjectId)).statusCode).toBe(201);
        expect((await submit(managerHeaders, ownGroup.id, subjectId)).statusCode).toBe(201);

        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([ownGroup.id]);
      });

      it('should accept the custom id of a subject in no group from a user in no group', async () => {
        const headers = await login((await createUser('STANDARD', [])).username);
        const subjectId = await storeSubject(null, customId({ name: DEFAULT_GROUP_NAME }));

        const response = await submit(headers, null, subjectId);

        expect(response.statusCode).toBe(201);
        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([]);
      });

      // Leaving the group out would otherwise answer with the stored subject, which they cannot read.
      it('should refuse a group user the custom id of a subject in no group, whether or not they name their group', async () => {
        const subjectId = await storeSubject(null, customId({ name: DEFAULT_GROUP_NAME }));

        for (const groupId of [ownGroup.id, null]) {
          expect((await submit(standardHeaders, groupId, subjectId)).statusCode).toBe(409);
        }
        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([]);
        await expect(prisma.session.count({ where: { subjectId } })).resolves.toBe(1);
      });

      // Once stored in this group, the id would be refused to the group whose scope it carries.
      it("should refuse everyone a new custom id scoped to another group, and leave it to that group's users", async () => {
        const subjectId = customId(foreignGroup);
        const member = await createUser('STANDARD', [ownGroup.id, foreignGroup.id]);
        for (const headers of [standardHeaders, adminHeaders, await login(member.username)]) {
          expect((await submit(headers, ownGroup.id, subjectId)).statusCode).toBe(409);
        }
        await expect(findGroupIds(subjectId)).resolves.toBeUndefined();

        const response = await submit(await login(outsider.username), foreignGroup.id, subjectId);

        expect(response.statusCode).toBe(201);
        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([foreignGroup.id]);
      });

      it('should accept a new custom id with no scope, or one that matches no group', async () => {
        for (const subjectId of [randomUUID(), customId({ name: 'No Such Group' })]) {
          expect((await submit(standardHeaders, ownGroup.id, subjectId)).statusCode).toBe(201);
          await expect(findGroupIds(subjectId)).resolves.toStrictEqual([ownGroup.id]);
        }
      });

      it("should accept the group's own custom id left in no group by a request that failed halfway", async () => {
        const subjectId = customId(ownGroup);
        await prisma.subject.create({ data: { groupIds: [], id: subjectId } });

        const response = await submit(standardHeaders, ownGroup.id, subjectId);

        expect(response.statusCode).toBe(201);
        await expect(findGroupIds(subjectId)).resolves.toStrictEqual([ownGroup.id]);
      });

      it('should let a user who can read both groups link a custom id from one to the other', async () => {
        const member = await createUser('STANDARD', [ownGroup.id, foreignGroup.id]);
        for (const headers of [adminHeaders, await login(member.username)]) {
          const subjectId = await storeSubject(foreignGroup.id, customId(foreignGroup));

          const response = await submit(headers, ownGroup.id, subjectId);

          expect(response.statusCode).toBe(201);
          await expect(findGroupIds(subjectId)).resolves.toStrictEqual([foreignGroup.id, ownGroup.id]);
        }
      });
    });

    it("should write none of an upload that has another group's custom id in one row", async () => {
      const foreignId = await storeSubject(foreignGroup.id, customId(foreignGroup));
      const newId = customId(ownGroup);

      const response = await uploadRows(standardHeaders, ownGroup.id, newId, foreignId);

      expect(response.statusCode).toBe(409);
      await expect(findGroupIds(newId)).resolves.toBeUndefined();
      await expect(prisma.instrumentRecord.count({ where: { subjectId: foreignId } })).resolves.toBe(0);
    });
  });

  // A record joins the session and the subject it names, and an export of the record shows details of
  // both. All three ids come from the client, so each is checked against the session.
  describe('POST /v1/instrument-records', () => {
    type RecordIds = { groupId?: string; sessionId: string; subjectId: string };

    /** A session for a new subject, started by whoever the headers name. */
    const startSession = async (headers: AuthHeaders, groupId: null | string, username?: string): Promise<Session> => {
      const response = await requestAsNewClient(headers, {
        method: 'POST',
        payload: {
          date: new Date(),
          groupId,
          subjectData: { dateOfBirth: new Date('1990-01-02'), id: randomBytes(32).toString('hex'), sex: 'FEMALE' },
          type: 'IN_PERSON',
          username
        },
        url: '/v1/sessions'
      });
      expect(response.statusCode).toBe(201);
      return response.json<Session>();
    };

    const createRecord = (headers: AuthHeaders, ids: RecordIds) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: { data: { score: 1 }, date: new Date(), instrumentId, ...ids },
        url: '/v1/instrument-records'
      });
    };

    const idsOf = ({ groupId, id, subjectId }: Session): RecordIds => {
      return { groupId: groupId ?? undefined, sessionId: id, subjectId };
    };

    it('should refuse ids that are not of one session the caller may use, with one answer and writing nothing', async () => {
      const member = await createUser('GROUP_MANAGER', [ownGroup.id, foreignGroup.id]);
      const memberHeaders = await login(member.username);
      const own = idsOf(await startSession(managerHeaders, ownGroup.id));
      const other = idsOf(await startSession(managerHeaders, ownGroup.id));
      const foreign = idsOf(await startSession(adminHeaders, foreignGroup.id));
      const ungrouped = idsOf(await startSession(adminHeaders, null));
      const cases: { headers: AuthHeaders; ids: RecordIds; what: string }[] = [
        { headers: managerHeaders, ids: { ...own, subjectId: foreign.subjectId }, what: "another group's subject" },
        { headers: managerHeaders, ids: { ...own, sessionId: foreign.sessionId }, what: "another group's session" },
        { headers: managerHeaders, ids: foreign, what: "another group's session, subject and group" },
        { headers: managerHeaders, ids: { ...foreign, groupId: undefined }, what: 'the same, naming no group' },
        { headers: managerHeaders, ids: { ...own, subjectId: other.subjectId }, what: "another session's subject" },
        { headers: memberHeaders, ids: { ...own, groupId: foreignGroup.id }, what: "a group not the session's" },
        { headers: adminHeaders, ids: { ...ungrouped, groupId: ownGroup.id }, what: 'a group for a session in none' },
        { headers: managerHeaders, ids: ungrouped, what: 'a session in no group, from a member of one' },
        { headers: managerHeaders, ids: { ...own, sessionId: '0'.repeat(24) }, what: 'a session that does not exist' },
        { headers: managerHeaders, ids: { ...own, subjectId: randomUUID() }, what: 'a subject that does not exist' }
      ];
      for (const { headers, ids, what } of cases) {
        const response = await createRecord(headers, ids);
        expect.soft(response.json(), what).toStrictEqual({
          error: 'Not Found',
          message: 'Failed to find a session with the given ID, subject and group',
          statusCode: 404
        });
      }
      const sessionIds = [own, other, foreign, ungrouped].map(({ sessionId }) => sessionId);
      await expect(prisma.instrumentRecord.count({ where: { sessionId: { in: sessionIds } } })).resolves.toBe(0);
    });

    it("should leave another group's subject and session out of the caller's export, having refused the records", async () => {
      const own = idsOf(await startSession(managerHeaders, ownGroup.id));
      const foreign = idsOf(await startSession(adminHeaders, foreignGroup.id));
      expect((await createRecord(managerHeaders, own)).statusCode).toBe(201);
      await createRecord(managerHeaders, { ...own, subjectId: foreign.subjectId });
      await createRecord(managerHeaders, { ...own, sessionId: foreign.sessionId });

      const response = await request(managerHeaders, { method: 'GET', url: '/v1/instrument-records/export' });

      expect(response.statusCode).toBe(200);
      expect(response.rawPayload.includes(own.subjectId)).toBe(true);
      expect(response.rawPayload.includes(foreign.subjectId)).toBe(false);
      expect(response.rawPayload.includes(foreign.sessionId)).toBe(false);
    });

    it('should accept a record of a session the caller may use, whether or not they name its group', async () => {
      const userInNoGroup = await createUser('STANDARD', []);
      const member = await createUser('STANDARD', [ownGroup.id, foreignGroup.id]);
      const cases: { groupIds: (null | string)[]; headers: AuthHeaders; what: string }[] = [
        { groupIds: [ownGroup.id], headers: standardHeaders, what: 'a standard user' },
        { groupIds: [ownGroup.id], headers: managerHeaders, what: 'a group manager' },
        { groupIds: [ownGroup.id, null], headers: adminHeaders, what: 'an administrator' },
        {
          groupIds: [ownGroup.id, foreignGroup.id],
          headers: await login(member.username),
          what: 'a user in two groups'
        },
        { groupIds: [null], headers: await login(userInNoGroup.username), what: 'a user in no group' }
      ];
      for (const { groupIds, headers, what } of cases) {
        for (const groupId of groupIds) {
          const ids = idsOf(await startSession(headers, groupId));
          expect.soft((await createRecord(headers, ids)).statusCode, what).toBe(201);
          expect.soft((await createRecord(headers, { ...ids, groupId: undefined })).statusCode, what).toBe(201);
        }
      }
    });

    // The permissions guide lists what administering an instrument takes, and reading sessions is not in it.
    it('should accept a record of the session an account started itself, without permission to read sessions', async () => {
      const { id, username } = await createUser(null, [ownGroup.id]);
      await setPermissions(id, [
        { action: 'create', groupId: null, subject: 'InstrumentRecord' },
        { action: 'create', groupId: null, subject: 'Session' },
        { action: 'read', groupId: ownGroup.id, subject: 'Group' },
        { action: 'read', groupId: null, subject: 'Instrument' },
        { action: 'read', groupId: ownGroup.id, subject: 'Subject' },
        { action: 'read', groupId: ownGroup.id, subject: 'User' }
      ]);
      const headers = await login(username);

      const response = await createRecord(headers, idsOf(await startSession(headers, ownGroup.id, username)));

      expect(response.statusCode).toBe(201);
    });
  });

  // The route guard asks only whether the caller may create something of the type, so a rule limited to
  // one of their groups passes it for all of them.
  describe('a permission to create limited to some groups', () => {
    const startSession = (headers: AuthHeaders, groupId: null | string, subjectId: string) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: { date: new Date(), groupId, subjectData: { id: subjectId }, type: 'IN_PERSON' },
        url: '/v1/sessions'
      });
    };

    const uploadRow = (headers: AuthHeaders, groupId: null | string, subjectId: string) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: {
          groupId: groupId ?? undefined,
          instrumentId,
          records: [{ data: { score: 1 }, date: new Date(), subjectId }]
        },
        url: '/v1/instrument-records/upload'
      });
    };

    const createRecord = (headers: AuthHeaders, groupId: null | string, { id, subjectId }: Session) => {
      return requestAsNewClient(headers, {
        method: 'POST',
        payload: {
          data: { score: 1 },
          date: new Date(),
          groupId: groupId ?? undefined,
          instrumentId,
          sessionId: id,
          subjectId
        },
        url: '/v1/instrument-records'
      });
    };

    /** A record in a session an administrator started, so that only the record depends on the caller. */
    const recordInNewSession = async (headers: AuthHeaders, groupId: null | string, subjectId: string) => {
      const session = await startSession(adminHeaders, groupId, subjectId);
      expect(session.statusCode).toBe(201);
      return createRecord(headers, groupId, session.json<Session>());
    };

    const countRows = async (subjectId: string) => ({
      records: await prisma.instrumentRecord.count({ where: { subjectId } }),
      sessions: await prisma.session.count({ where: { subjectId } }),
      subjects: await prisma.subject.count({ where: { id: subjectId } })
    });

    /** Derived from an identity rather than custom, so that no group's scope on it decides anything here. */
    const newSubjectId = () => randomBytes(32).toString('hex');

    /** What the routes call for besides creating, in every group. */
    const readPermissions = ['Group', 'Instrument', 'Session'].map((subject) => ({ action: 'read', subject }));

    /** A member of both groups who may create sessions and records in their own group only. */
    let limitedHeaders: AuthHeaders;
    /** A member of both groups whose permission set lets them create in the groups they belong to. */
    let setHolderHeaders: AuthHeaders;
    let standardMemberHeaders: AuthHeaders;
    let standardInNoGroupHeaders: AuthHeaders;

    beforeAll(async () => {
      const groupIds = [ownGroup.id, foreignGroup.id];

      const limited = await createUser(null, groupIds);
      await setPermissions(limited.id, [
        { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRecord' },
        { action: 'create', groupId: ownGroup.id, subject: 'Session' },
        ...readPermissions.map((permission) => ({ ...permission, groupId: null }))
      ]);
      limitedHeaders = await login(limited.username);

      const permissionSet = await request(adminHeaders, {
        method: 'POST',
        payload: {
          name: `Authorization ${randomUUID()}`,
          rules: [
            { action: 'create', scope: 'HOLDER_GROUPS', subject: 'InstrumentRecord' },
            { action: 'create', scope: 'HOLDER_GROUPS', subject: 'Session' },
            ...readPermissions.map((permission) => ({ ...permission, scope: 'ALL_GROUPS' }))
          ]
        },
        url: '/v1/permission-sets'
      });
      expect(permissionSet.statusCode).toBe(201);
      const setHolder = await createUser(null, groupIds);
      const linked = await request(adminHeaders, {
        method: 'PUT',
        payload: { kind: 'permissionSet', permissionSetId: permissionSet.json<{ id: string }>().id },
        url: `/v1/users/${setHolder.id}/permissions`
      });
      expect(linked.statusCode).toBe(200);
      setHolderHeaders = await login(setHolder.username);

      standardMemberHeaders = await login((await createUser('STANDARD', groupIds)).username);
      standardInNoGroupHeaders = await login((await createUser('STANDARD', [])).username);
    });

    describe.each([
      {
        kept: { records: 0, sessions: 0, subjects: 0 },
        refusal: 403,
        route: 'POST /v1/sessions',
        submit: startSession
      },
      {
        kept: { records: 0, sessions: 0, subjects: 0 },
        refusal: 403,
        route: 'POST /v1/instrument-records/upload',
        submit: uploadRow
      },
      {
        // The session and subject the administrator made beforehand.
        kept: { records: 0, sessions: 1, subjects: 1 },
        refusal: 404,
        route: 'POST /v1/instrument-records',
        submit: recordInNewSession
      }
    ])('$route', ({ kept, refusal, submit }) => {
      it('should accept the group that the permission is for', async () => {
        expect((await submit(limitedHeaders, ownGroup.id, newSubjectId())).statusCode).toBe(201);
      });

      it("should refuse the caller's other group, writing nothing", async () => {
        const subjectId = newSubjectId();

        const response = await submit(limitedHeaders, foreignGroup.id, subjectId);

        expect(response.statusCode).toBe(refusal);
        await expect(countRows(subjectId)).resolves.toStrictEqual(kept);
      });

      it('should refuse leaving the group out, writing nothing, since the permission is for a group', async () => {
        const subjectId = newSubjectId();

        const response = await submit(limitedHeaders, null, subjectId);

        expect(response.statusCode).toBe(refusal);
        await expect(countRows(subjectId)).resolves.toStrictEqual(kept);
      });

      it('should accept every group of a user whose permission set is for the groups of its holder', async () => {
        for (const groupId of [ownGroup.id, foreignGroup.id]) {
          expect((await submit(setHolderHeaders, groupId, newSubjectId())).statusCode).toBe(201);
        }
      });

      it('should accept every group of a standard user, whose role is not limited to a group', async () => {
        for (const groupId of [ownGroup.id, foreignGroup.id]) {
          expect((await submit(standardMemberHeaders, groupId, newSubjectId())).statusCode).toBe(201);
        }
      });

      it('should accept no group from a standard user who belongs to none', async () => {
        expect((await submit(standardInNoGroupHeaders, null, newSubjectId())).statusCode).toBe(201);
      });
    });

    it('should answer that a group does not exist, not that creating is refused, when the caller cannot read it', async () => {
      const { id, username } = await createUser(null, [ownGroup.id]);
      await setPermissions(id, [
        { action: 'create', groupId: ownGroup.id, subject: 'InstrumentRecord' },
        { action: 'create', groupId: ownGroup.id, subject: 'Session' },
        { action: 'read', groupId: ownGroup.id, subject: 'Group' },
        { action: 'read', groupId: null, subject: 'Instrument' }
      ]);
      const headers = await login(username);

      const session = await startSession(headers, foreignGroup.id, newSubjectId());
      const upload = await uploadRow(headers, foreignGroup.id, newSubjectId());

      expect.soft(session.statusCode, 'POST /v1/sessions').toBe(404);
      expect.soft(upload.statusCode, 'POST /v1/instrument-records/upload').toBe(404);
    });

    // The record would be saved in no group, though its session is in one that the permission is for.
    it('should refuse a record that leaves out the group of its session', async () => {
      const subjectId = newSubjectId();
      const session = await startSession(adminHeaders, ownGroup.id, subjectId);

      const response = await createRecord(limitedHeaders, null, session.json<Session>());

      expect(response.statusCode).toBe(404);
      await expect(countRows(subjectId)).resolves.toMatchObject({ records: 0 });
    });
  });

  // The token a user who must reset their password is issued carries no permission but to read
  // themselves, so a client that ignores the web app's redirect to the reset page still reaches nothing.
  describe('a user who must reset their password', () => {
    let user: User;
    let headers: AuthHeaders;

    beforeAll(async () => {
      user = await createUser('GROUP_MANAGER', [ownGroup.id], { mustResetPassword: true });
      headers = await login(user.username);
    });

    it.each(['/v1/subjects', '/v1/sessions', '/v1/groups', '/v1/assignments'])(
      'should be refused GET %s by the api, not only by the router',
      async (url) => {
        expect((await request(headers, { method: 'GET', url })).statusCode).toBe(403);
      }
    );

    // `read User` is granted, because the reset itself is gated on it. `@RouteAccess` only checks the
    // subject type, so this route answers 200; what confines it is the rule's condition, applied by
    // `accessibleQuery`, which reduces the list to the one user asking.
    it('should read only their own account from the user list', async () => {
      const response = await request(headers, { method: 'GET', url: '/v1/users' });
      expect(response.statusCode).toBe(200);
      expect(response.json<User[]>().map(({ id }) => id)).toStrictEqual([user.id]);
    });
  });
});
