import { randomBytes, randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { $AuditLogsPage } from '@opendatacapture/schemas/audit';
import type { InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { Session } from '@opendatacapture/schemas/session';
import type { $CreateSubjectData, Subject } from '@opendatacapture/schemas/subject';
import type { SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import type { Prisma } from '@prisma/client';
import { omit } from 'lodash-es';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SubjectNamesService } from '@/subjects/subject-names.service';

import { defineSuite, scoreFormBundle } from '../helpers';

type AuthHeaders = { authorization: string };

const PASSWORD = 'DataCapture2025_Test';

/** Logins come from an address of their own, so they spend none of the default address's throttle budget. */
const LOGIN_ADDRESS = '192.0.2.120';

const ADA = { dateOfBirth: new Date('1990-01-01'), firstName: 'Ada', lastName: 'Lovelace', sex: 'FEMALE' } as const;

/**
 * Whether an instance saves the names of subjects, and the deletion that turning it off performs. Runs
 * after `11-subject-identification`, which saves the same settings document without this setting and so
 * must leave it as setup stored it.
 */
export default defineSuite('subject names', function () {
  let adminHeaders: AuthHeaders;
  let groupIds: [string, string];
  let instrumentId: string;
  let prismaClient: RuntimePrismaClient;
  let standardHeaders: AuthHeaders;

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

  const post = async <TResult>(url: string, payload: object): Promise<TResult> => {
    const response = await this.app.inject({ headers: adminHeaders, method: 'POST', payload, url });
    expect(response.statusCode).toBe(201);
    return response.json<TResult>();
  };

  const createGroup = async () => {
    const { id } = await post<{ id: string }>('/v1/groups', { name: `Names ${randomUUID()}`, type: 'CLINICAL' });
    return id;
  };

  const startSession = (groupId: null | string, subjectData: $CreateSubjectData) => {
    return post<Session>('/v1/sessions', { date: new Date(), groupId, subjectData, type: 'IN_PERSON' });
  };

  const isNameSavingEnabled = async () => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'GET',
      url: '/v1/subjects/identification/settings'
    });
    return response.json<SubjectIdentificationSettings>().isNameSavingEnabled;
  };

  /** Saves the settings as they are but for the names, as an administrator who changes only that would. */
  const saveSettings = async (update: { isNameSavingEnabled?: boolean }) => {
    const url = '/v1/subjects/identification/settings';
    const { customFields, isCustomFieldsLocked, offeredMethods } = (
      await this.app.inject({ headers: adminHeaders, method: 'GET', url })
    ).json<SubjectIdentificationSettings>();
    return this.app.inject({
      headers: adminHeaders,
      method: 'PUT',
      payload: { customFields, expectedIsCustomFieldsLocked: isCustomFieldsLocked, offeredMethods, ...update },
      url
    });
  };

  const findSubject = (id: string) => prismaClient.subject.findUniqueOrThrow({ where: { id } });

  const findNameDeletions = async () => {
    const response = await this.app.inject({
      headers: adminHeaders,
      method: 'GET',
      query: { action: 'UPDATE', entity: 'SUBJECT' },
      url: '/v1/audit/logs'
    });
    return response.json<$AuditLogsPage>();
  };

  const nameHash = () => randomBytes(32).toString('hex');

  beforeAll(async () => {
    prismaClient = this.app.get<RuntimePrismaClient>(PRISMA_CLIENT_TOKEN);
    adminHeaders = await login('admin');
    groupIds = [await createGroup(), await createGroup()];
    const username = `names-${randomUUID()}`;
    await post('/v1/users', {
      basePermissionLevel: 'STANDARD',
      firstName: 'Names',
      groupIds: [groupIds[0]],
      lastName: 'User',
      password: PASSWORD,
      username
    });
    standardHeaders = await login(username);
    instrumentId = (await this.app.get(InstrumentsService).create({ bundle: scoreFormBundle('SUBJECT_NAMES_SCORE') }))
      .id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('on a new instance', () => {
    it('should not save names, as setup stored explicitly', async () => {
      await expect(isNameSavingEnabled()).resolves.toBe(false);
      const setupState = await prismaClient.setupState.findFirstOrThrow();
      expect(setupState.subjectIdentificationSettings?.isNameSavingEnabled).toBe(false);
    });

    it('should accept a session that carries names, saving the date of birth and sex without them', async () => {
      const id = nameHash();
      const { subject } = await startSession(groupIds[0], { ...ADA, id });
      expect(subject).toMatchObject({ firstName: null, lastName: null, sex: 'FEMALE' });
      await expect(findSubject(id)).resolves.toMatchObject({
        dateOfBirth: ADA.dateOfBirth,
        firstName: null,
        lastName: null
      });
    });

    it('should not suggest a subject identified by name as a custom id, though it has no name saved', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      const response = await this.app.inject({
        headers: adminHeaders,
        method: 'GET',
        url: `/v1/subjects/groups/${groupIds[0]}/custom-ids`
      });
      expect(response.json()).not.toContain(id);
    });
  });

  /** Rewrites the stored settings as an earlier release left them, by removing a field it did not write. */
  const unsetSetupStateField = async (field: string) => {
    await prismaClient.$runCommandRaw({
      update: 'SetupStateModel',
      updates: [{ q: {}, u: { $unset: { [field]: '' } } }]
    });
  };

  // An earlier release stored these settings only once an administrator saved them.
  describe('on an instance set up before the setting existed that never saved these settings', () => {
    beforeEach(() => unsetSetupStateField('subjectIdentificationSettings'));

    it('should go on saving names when other settings are first saved', async () => {
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      expect((await saveSettings({})).statusCode).toBe(200);
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada' });
    });

    it('should delete the names saved when the first settings saved turn it off', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      expect((await saveSettings({ isNameSavingEnabled: false })).statusCode).toBe(200);
      await expect(isNameSavingEnabled()).resolves.toBe(false);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: null, lastName: null });
    });
  });

  describe('on an instance set up before the setting existed that saved these settings', () => {
    beforeAll(() => unsetSetupStateField('subjectIdentificationSettings.isNameSavingEnabled'));

    it('should go on saving names, and report so rather than report no value', async () => {
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    });

    it('should go on saving names, and keep those saved, when other settings are saved', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      expect((await saveSettings({})).statusCode).toBe(200);
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada' });
    });
  });

  describe('GET /v1/subjects/identification/saved-names', () => {
    const getSavedNames = (headers: AuthHeaders) => {
      return this.app.inject({ headers, method: 'GET', url: '/v1/subjects/identification/saved-names' });
    };

    it('should refuse anyone but an administrator', async () => {
      expect((await getSavedNames(standardHeaders)).statusCode).toBe(403);
    });

    // MongoDB tells a field that is absent from one that is null, and a subject without a name may have either.
    it('should count a subject with either name, but none whose names are absent or null', async () => {
      const before = (await getSavedNames(adminHeaders)).json<{ subjectCount: number }>().subjectCount;
      await startSession(groupIds[0], { ...ADA, id: nameHash() });
      await startSession(groupIds[1], { id: `Names$${randomUUID()}`, lastName: 'Lovelace' });
      await startSession(null, { id: `root$${randomUUID()}` });
      await prismaClient.subject.create({ data: { firstName: null, id: nameHash(), lastName: null } });
      expect((await getSavedNames(adminHeaders)).json()).toStrictEqual({ subjectCount: before + 2 });
    });
  });

  describe('turning it off', () => {
    beforeAll(async () => {
      expect((await saveSettings({ isNameSavingEnabled: true })).statusCode).toBe(200);
    });

    it('should refuse anyone but an administrator, deleting nothing', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      const response = await this.app.inject({
        headers: standardHeaders,
        method: 'PUT',
        payload: {
          customFields: null,
          expectedIsCustomFieldsLocked: false,
          isNameSavingEnabled: false,
          offeredMethods: ['CUSTOM_ID']
        },
        url: '/v1/subjects/identification/settings'
      });
      expect(response.statusCode).toBe(403);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada' });
    });

    // A validator on the collection makes the database itself refuse one of the deletions.
    it('should leave the setting on and every name in place when a deletion fails', async () => {
      const [id, protectedId] = [nameHash(), nameHash()];
      await startSession(groupIds[0], { ...ADA, id });
      await startSession(groupIds[1], { ...ADA, id: protectedId });
      const setValidator = (validator: Prisma.InputJsonObject) => {
        return prismaClient.$runCommandRaw({ collMod: 'SubjectModel', validator });
      };
      await setValidator({ $or: [{ _id: { $ne: protectedId } }, { firstName: { $type: 'string' } }] });
      const { total } = await findNameDeletions();
      try {
        expect((await saveSettings({ isNameSavingEnabled: false })).statusCode).toBe(500);
      } finally {
        await setValidator({});
      }
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
      await expect(findNameDeletions()).resolves.toMatchObject({ total });
    });

    it('should delete the names of every subject in every group, and nothing else', async () => {
      const subjectIds = [nameHash(), nameHash(), `Names$${randomUUID()}`, `root$${randomUUID()}`];
      const sessions = await Promise.all([
        startSession(groupIds[0], { ...ADA, id: subjectIds[0]! }),
        startSession(groupIds[1], { ...ADA, id: subjectIds[1]! }),
        startSession(groupIds[1], { ...ADA, id: subjectIds[2]! }),
        startSession(null, { ...ADA, id: subjectIds[3]! })
      ]);
      const record = await post<InstrumentRecord>('/v1/instrument-records', {
        data: { score: 1 },
        date: new Date(),
        groupId: groupIds[0],
        instrumentId,
        sessionId: sessions[0].id,
        subjectId: subjectIds[0]
      });
      const readState = async () => {
        const subjects = await prismaClient.subject.findMany({ orderBy: { id: 'asc' } });
        // Two reads of one row are never equal as they are: libnest adds a computed field to each.
        const toPlainRows = (rows: object[]) => JSON.parse(JSON.stringify(rows)) as { [key: string]: unknown }[];
        return {
          names: subjects.flatMap(({ firstName, lastName }) => [firstName, lastName]).filter((name) => name !== null),
          records: toPlainRows(await prismaClient.instrumentRecord.findMany({ orderBy: { id: 'asc' } })),
          sessions: toPlainRows(await prismaClient.session.findMany({ orderBy: { id: 'asc' } })),
          subjects: toPlainRows(subjects.map((subject) => omit(subject, ['firstName', 'lastName', 'updatedAt'])))
        };
      };
      const before = await readState();
      expect(before.names.length).toBeGreaterThanOrEqual(2 * subjectIds.length);
      expect(before.records.map(({ id }) => id)).toContain(record.id);

      expect((await saveSettings({ isNameSavingEnabled: false })).statusCode).toBe(200);

      await expect(readState()).resolves.toStrictEqual({ ...before, names: [] });
      await expect(isNameSavingEnabled()).resolves.toBe(false);
    });

    it('should record the deletion once, by who made it and how many subjects lost a name, but no name', async () => {
      await saveSettings({ isNameSavingEnabled: true });
      await startSession(groupIds[0], { ...ADA, id: nameHash() });
      await startSession(groupIds[1], { ...ADA, id: nameHash() });
      const { total } = await findNameDeletions();

      await saveSettings({ isNameSavingEnabled: false });

      const page = await findNameDeletions();
      expect(page.total).toBe(total + 1);
      expect(page.data[0]).toMatchObject({
        metadata: { fields: 'firstName,lastName', subjectCount: '2' },
        user: { username: 'admin' }
      });
      expect(JSON.stringify(page.data[0])).not.toMatch(/Ada|Lovelace/);
    });

    // The session read the setting just before it was turned off, and saves its subject just after.
    it('should leave no name behind for a session being started as it is turned off', async () => {
      vi.spyOn(this.app.get(SubjectNamesService), 'isSavingEnabled').mockResolvedValueOnce(true);
      const id = nameHash();
      const { subject } = await startSession(groupIds[0], { ...ADA, id });
      expect(subject).toMatchObject({ firstName: null, lastName: null });
      await expect(findSubject(id)).resolves.toMatchObject({ dateOfBirth: ADA.dateOfBirth, firstName: null });
    });
  });

  describe('turning it on', () => {
    const subjects: { existing: $CreateSubjectData; new: $CreateSubjectData } = {
      existing: { ...ADA, id: nameHash() },
      new: { ...ADA, id: nameHash() }
    };

    beforeAll(async () => {
      await startSession(groupIds[0], subjects.existing);
      await saveSettings({ isNameSavingEnabled: true });
    });

    it('should save the names of subjects created afterwards', async () => {
      await startSession(groupIds[0], subjects.new);
      await expect(findSubject(subjects.new.id)).resolves.toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    });

    it('should give no name to a subject who already exists when it is typed again', async () => {
      const session = await startSession(groupIds[1], subjects.existing);
      expect(session.subject satisfies null | Subject).toMatchObject({ firstName: null, lastName: null });
    });
  });
});
