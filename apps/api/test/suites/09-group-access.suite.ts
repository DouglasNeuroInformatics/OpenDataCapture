import { randomUUID } from 'node:crypto';

import type { Group } from '@opendatacapture/schemas/group';
import type { Session } from '@opendatacapture/schemas/session';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';

import { InstrumentsService } from '@/instruments/instruments.service';

import { defineSuite, scoreFormBundle } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

type AuthHeaders = { authorization: string };

export default defineSuite('group access', function () {
  let adminHeaders: AuthHeaders;

  const login = async (username: string): Promise<AuthHeaders> => {
    const response = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username },
      url: '/v1/auth/login'
    });
    expect(response.statusCode).toBe(200);
    return { authorization: `Bearer ${response.json<{ accessToken: string }>().accessToken}` };
  };

  const createGroup = async (): Promise<Group> => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { name: `Group Access ${randomUUID()}`, type: 'CLINICAL' },
      url: '/v1/groups'
    });
    expect(response.statusCode).toBe(201);
    return response.json<Group>();
  };

  /** A group manager of `group`, by username; every one shares {@link PASSWORD}. */
  const createManager = async (group: Group): Promise<string> => {
    const username = `group-access-${randomUUID()}`;
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: {
        basePermissionLevel: 'GROUP_MANAGER',
        firstName: 'Group',
        groupIds: [group.id],
        lastName: 'Manager',
        password: PASSWORD,
        username
      },
      url: '/v1/users'
    });
    expect(response.statusCode).toBe(201);
    return username;
  };

  const readGroup = (id: string, headers: AuthHeaders) => {
    return this.app.inject({ headers, method: 'GET', url: `/v1/groups/${id}` });
  };

  beforeAll(async () => {
    adminHeaders = await login('admin');
  });

  // Deliberately POST alone, without the PATCH a seeding helper follows it with, so creation must
  // connect the instrument itself. An uploaded instrument has no `sourceRepoId` key at all, and the
  // selection has to match that absence as well as an explicit null.
  it('should give a newly created group access to every uploaded instrument', async () => {
    const instrument = await this.app.get(InstrumentsService).create({ bundle: scoreFormBundle('GROUP_ACCESS_NEW') });

    const group = await createGroup();

    expect(group.accessibleInstrumentIds).toContain(instrument.id);
  });

  it('should keep the accessible instruments and settings a group manager saves for their group', async () => {
    const instruments = await Promise.all(
      ['GROUP_ACCESS_KEPT', 'GROUP_ACCESS_DROPPED'].map((name) => {
        return this.app.get(InstrumentsService).create({ bundle: scoreFormBundle(name) });
      })
    );
    const group = await createGroup();
    const managerHeaders = await login(await createManager(group));
    const accessibleInstrumentIds = group.accessibleInstrumentIds.filter((id) => id !== instruments[1]!.id);

    const update = await this.app.inject({
      headers: managerHeaders,
      method: 'PATCH',
      payload: {
        accessibleInstrumentIds,
        expectedUpdatedAt: group.updatedAt,
        settings: { seriesCompletionAnimation: 'none', subjectIdDisplayLength: 6 }
      },
      url: `/v1/groups/${group.id}`
    });
    expect(update.statusCode).toBe(200);

    const saved = (await readGroup(group.id, managerHeaders)).json<Group>();
    expect(saved.accessibleInstrumentIds).toContain(instruments[0]!.id);
    expect(saved.accessibleInstrumentIds).not.toContain(instruments[1]!.id);
    expect(saved.settings.subjectIdDisplayLength).toBe(6);
    // The group's override of the instance-wide completion animation is stored with the rest of its
    // settings, so a study that needs no celebration keeps that choice.
    expect(saved.settings.seriesCompletionAnimation).toBe('none');
  });

  // The selection is replaced wholesale, so a manager saving one composed against an older revision
  // would discard whatever was granted since — including a series the group created in the meantime.
  it('should refuse an accessible instrument selection that names no revision to replace', async () => {
    const group = await createGroup();
    const managerHeaders = await login(await createManager(group));

    const update = await this.app.inject({
      headers: managerHeaders,
      method: 'PATCH',
      payload: { accessibleInstrumentIds: [] },
      url: `/v1/groups/${group.id}`
    });

    expect(update.statusCode).toBe(400);
    expect((await readGroup(group.id, managerHeaders)).json<Group>().accessibleInstrumentIds).not.toHaveLength(0);
  });

  // A save compares the revision it names with the stored one before it writes. Another save can land after
  // that comparison, and then only the write itself can refuse it. The save here looks up the session
  // instrument it names in between, which is where the other one is made to land.
  it('should refuse a save with a conflict when another one lands between its revision check and its write', async () => {
    const instrumentsService = this.app.get(InstrumentsService);
    const instrument = await instrumentsService.create({ bundle: scoreFormBundle('GROUP_ACCESS_CONFLICT') });
    const group = await createGroup();
    const managerHeaders = await login(await createManager(group));
    const save = (settings: Partial<Group['settings']>) => {
      return this.app.inject({
        headers: managerHeaders,
        method: 'PATCH',
        payload: { expectedUpdatedAt: group.updatedAt, settings },
        url: `/v1/groups/${group.id}`
      });
    };

    const findInstrument = instrumentsService.findById.bind(instrumentsService);
    const findInstrumentSpy = vi.spyOn(instrumentsService, 'findById').mockImplementationOnce(async (...args) => {
      await save({ subjectIdDisplayLength: 6 });
      return findInstrument(...args);
    });
    onTestFinished(() => findInstrumentSpy.mockRestore());

    const response = await save({ sessionInstrumentId: instrument.id });

    expect(response.statusCode).toBe(409);
    const { settings } = (await readGroup(group.id, managerHeaders)).json<Group>();
    expect(settings.subjectIdDisplayLength).toBe(6);
    expect(settings.sessionInstrumentId ?? null).toBeNull();
  });

  // An archive reaches a member only through the token they are issued next, so each read signs in
  // afresh.
  it('should take an archived group and its subjects away from its members, and give them back on unarchive', async () => {
    const group = await createGroup();
    const session = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { date: new Date(), groupId: group.id, subjectData: { id: randomUUID() }, type: 'IN_PERSON' },
      url: '/v1/sessions'
    });
    expect(session.statusCode).toBe(201);
    const { subjectId } = session.json<Session>();
    const username = await createManager(group);

    const readAsMember = async () => {
      const headers = await login(username);
      const [groupResponse, subjectResponse] = await Promise.all([
        readGroup(group.id, headers),
        this.app.inject({ headers, method: 'GET', url: `/v1/subjects/${subjectId}` })
      ]);
      return { group: groupResponse.statusCode, subject: subjectResponse.statusCode };
    };
    const setArchived = async (action: 'archive' | 'unarchive') => {
      const response = await this.app.inject({
        headers: adminHeaders,
        method: 'PATCH',
        url: `/v1/groups/${group.id}/${action}`
      });
      expect(response.statusCode).toBe(200);
    };

    expect(await readAsMember()).toStrictEqual({ group: 200, subject: 200 });
    await setArchived('archive');
    expect(await readAsMember()).toStrictEqual({ group: 404, subject: 404 });
    await setArchived('unarchive');
    expect(await readAsMember()).toStrictEqual({ group: 200, subject: 200 });
  });
});
