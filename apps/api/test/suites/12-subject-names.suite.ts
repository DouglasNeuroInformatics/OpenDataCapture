import { randomBytes, randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import type { $AuditLogsPage } from '@opendatacapture/schemas/audit';
import type { InstrumentRecord } from '@opendatacapture/schemas/instrument-records';
import type { Session } from '@opendatacapture/schemas/session';
import type { $CreateSubjectData, Subject } from '@opendatacapture/schemas/subject';
import type {
  $UpdateSubjectIdentificationSettingsData,
  SubjectIdentificationSettings
} from '@opendatacapture/schemas/subject-identification';
import { Prisma } from '@prisma/client';
import type { InjectOptions } from 'fastify';
import { omit } from 'lodash-es';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';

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

  let requestCount = 0;

  /** Sends each request from another address, so the many sessions started here never reach the throttle. */
  const inject = (options: InjectOptions) => {
    requestCount += 1;
    return this.app.inject({ remoteAddress: `198.51.100.${requestCount % 256}`, ...options });
  };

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
    const response = await inject({ headers: adminHeaders, method: 'POST', payload, url });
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
    const response = await inject({
      headers: adminHeaders,
      method: 'GET',
      url: '/v1/subjects/identification/settings'
    });
    return response.json<SubjectIdentificationSettings>().isNameSavingEnabled;
  };

  /** Saves the settings as they are but for the names, as an administrator who changes only that would. */
  const saveSettings = async (update: Partial<$UpdateSubjectIdentificationSettingsData>) => {
    const url = '/v1/subjects/identification/settings';
    const { customFields, isCustomFieldsLocked, offeredMethods } = (
      await inject({ headers: adminHeaders, method: 'GET', url })
    ).json<SubjectIdentificationSettings>();
    return inject({
      headers: adminHeaders,
      method: 'PUT',
      payload: { customFields, expectedIsCustomFieldsLocked: isCustomFieldsLocked, offeredMethods, ...update },
      url
    });
  };

  const findSubject = (id: string) => prismaClient.subject.findUniqueOrThrow({ where: { id } });

  const findNameDeletions = async () => {
    const response = await inject({
      headers: adminHeaders,
      method: 'GET',
      query: { action: 'UPDATE', entity: 'SUBJECT' },
      url: '/v1/audit/logs'
    });
    return response.json<$AuditLogsPage>();
  };

  const nameHash = () => randomBytes(32).toString('hex');

  /** Counts the transactions from now on that MongoDB aborts for writing a document another wrote first. */
  const countWriteConflicts = () => {
    const conflicts = { count: 0 };
    const runTransaction = prismaClient.$transaction.bind(prismaClient) as (...args: unknown[]) => Promise<unknown>;
    vi.spyOn(prismaClient, '$transaction').mockImplementation(async (...args: unknown[]) => {
      try {
        return await runTransaction(...args);
      } catch (error) {
        conflicts.count += Number(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034');
        throw error;
      }
    });
    return conflicts;
  };

  /** Starts a session that saves a name, and holds its transaction open once it wrote the setup document. */
  const holdSession = async () => {
    const subjectNamesService = this.app.get(SubjectNamesService);
    const isSavingEnabledForWrite = subjectNamesService.isSavingEnabledForWrite.bind(subjectNamesService);
    const [written, resumed] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    vi.spyOn(subjectNamesService, 'isSavingEnabledForWrite').mockImplementationOnce(async (transaction) => {
      const isEnabled = await isSavingEnabledForWrite(transaction);
      written.resolve();
      await resumed.promise;
      return isEnabled;
    });
    const subjectId = nameHash();
    const session = startSession(groupIds[0], { ...ADA, id: subjectId });
    await written.promise;
    const finish = async () => {
      resumed.resolve();
      await session;
    };
    return { finish, subjectId };
  };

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
      const response = await inject({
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

  // Setup seeds the demo before it stores its document, and a session may be started meanwhile.
  describe('while the instance is being set up', () => {
    it('should save no name while there is no setup document', async () => {
      const $Found = z.object({ cursor: z.object({ firstBatch: z.array(z.record(z.string(), z.json())).length(1) }) });
      const found = $Found.parse(await prismaClient.$runCommandRaw({ find: 'SetupStateModel' }));
      await prismaClient.setupState.deleteMany();
      const id = nameHash();
      try {
        await startSession(groupIds[0], { ...ADA, id });
      } finally {
        // eslint-disable-next-line perfectionist/sort-objects -- MongoDB takes the first key as the name of the command
        await prismaClient.$runCommandRaw({ insert: 'SetupStateModel', documents: found.cursor.firstBatch });
      }
      await expect(findSubject(id)).resolves.toMatchObject({ dateOfBirth: ADA.dateOfBirth, firstName: null });
    });
  });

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
      return inject({ headers, method: 'GET', url: '/v1/subjects/identification/saved-names' });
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
      const response = await inject({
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

    // A validator on a collection makes the database itself refuse one of the writes.
    it.each([
      { collection: 'SubjectModel', reason: 'one of the names cannot be deleted' },
      { collection: 'AuditLogModel', reason: 'the deletion cannot be recorded' }
    ])('should leave the setting on, every name in place and nothing recorded when $reason', async ({ collection }) => {
      const [id, protectedId] = [nameHash(), nameHash()];
      await startSession(groupIds[0], { ...ADA, id });
      await startSession(groupIds[1], { ...ADA, id: protectedId });
      const setValidator = (validator: Prisma.InputJsonObject) => {
        return prismaClient.$runCommandRaw({ collMod: collection, validator });
      };
      await setValidator(
        collection === 'SubjectModel'
          ? { $or: [{ _id: { $ne: protectedId } }, { firstName: { $type: 'string' } }] }
          : { entity: { $ne: 'SUBJECT' } }
      );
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
  });

  describe('turning it off for the number of names an administrator confirmed', () => {
    beforeEach(async () => {
      await saveSettings({ isNameSavingEnabled: false });
      await saveSettings({ isNameSavingEnabled: true });
    });

    it('should refuse to delete a name saved since they were told there was none, changing nothing', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      const { total } = await findNameDeletions();
      const response = await saveSettings({ expectedSavedNameCount: 0, isNameSavingEnabled: false });
      expect(response.statusCode).toBe(412);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      await expect(findNameDeletions()).resolves.toMatchObject({ total });
    });

    it('should delete the names when there are as many as they confirmed', async () => {
      const id = nameHash();
      await startSession(groupIds[0], { ...ADA, id });
      const update = { expectedSavedNameCount: 1, isNameSavingEnabled: false };
      expect((await saveSettings(update)).statusCode).toBe(200);
      await expect(findSubject(id)).resolves.toMatchObject({ firstName: null, lastName: null });
      // An administrator sends it again when the answer to the first is lost.
      expect((await saveSettings(update)).statusCode).toBe(200);
    });

    it('should count again when it runs again after a conflict with a session saving a name', async () => {
      const heldSession = await holdSession();
      const conflicts = countWriteConflicts();
      const turnedOff = saveSettings({ expectedSavedNameCount: 0, isNameSavingEnabled: false });
      await vi.waitFor(() => expect(conflicts.count).toBeGreaterThan(0));
      await heldSession.finish();

      expect((await turnedOff).statusCode).toBe(412);
      await expect(findSubject(heldSession.subjectId)).resolves.toMatchObject({ firstName: 'Ada' });
    });
  });

  describe('turning it off while removing the custom identifying fields', () => {
    const definition = { fields: [{ label: { en: 'Tag' }, pattern: '[0-9]+' }], label: { en: 'Animal' } };

    beforeEach(async () => {
      // Earlier suites identified subjects by the fields, which would lock any definition at once.
      const customFieldsSubjects = await prismaClient.subject.findMany({ where: { id: { startsWith: 'cf_' } } });
      const ids = customFieldsSubjects.map(({ id }) => id);
      await prismaClient.session.deleteMany({ where: { subjectId: { in: ids } } });
      await prismaClient.subject.deleteMany({ where: { id: { in: ids } } });
      const response = await saveSettings({ customFields: definition, isNameSavingEnabled: true });
      expect(response.statusCode).toBe(200);
    });

    const readDefinition = async () => {
      const { subjectIdentificationSettings } = await prismaClient.setupState.findFirstOrThrow();
      return subjectIdentificationSettings?.customFields;
    };

    it('should refuse once a conflict let the first subject be identified by the fields, keeping the definition', async () => {
      const stored = await readDefinition();
      const heldSession = await holdSession();
      const conflicts = countWriteConflicts();
      const removed = saveSettings({ customFields: null, isNameSavingEnabled: false });
      await vi.waitFor(() => expect(conflicts.count).toBeGreaterThan(0));
      await prismaClient.subject.create({ data: { id: `cf_${nameHash()}` } });
      await heldSession.finish();

      expect((await removed).statusCode).toBe(409);
      await expect(readDefinition()).resolves.toStrictEqual(stored);
      await expect(findSubject(heldSession.subjectId)).resolves.toMatchObject({ firstName: 'Ada' });
      await expect(isNameSavingEnabled()).resolves.toBe(true);
    });

    it('should refuse when the first such subject arrives while the names are being deleted', async () => {
      const stored = await readDefinition();
      const subjectNamesService = this.app.get(SubjectNamesService);
      const deleteAllNames = subjectNamesService.deleteAllNames.bind(subjectNamesService);
      vi.spyOn(subjectNamesService, 'deleteAllNames').mockImplementationOnce(async (transaction) => {
        const result = await deleteAllNames(transaction);
        await prismaClient.subject.create({ data: { id: `cf_${nameHash()}` } });
        return result;
      });
      expect((await saveSettings({ customFields: null, isNameSavingEnabled: false })).statusCode).toBe(409);
      await expect(readDefinition()).resolves.toStrictEqual(stored);
      await expect(isNameSavingEnabled()).resolves.toBe(true);
    });
  });

  // Each test stops one transaction just after it wrote the setup document, starts the other, and lets
  // the first go on only once the other has been refused that document at least once.
  describe('turning it off while a session saves a name', () => {
    beforeEach(async () => {
      await saveSettings({ isNameSavingEnabled: true });
      await startSession(groupIds[0], { ...ADA, id: nameHash() });
    });

    it('should delete the name when the session was first', async () => {
      const deleteAllNames = vi.spyOn(this.app.get(SubjectNamesService), 'deleteAllNames');
      const heldSession = await holdSession();
      const conflicts = countWriteConflicts();
      const turnedOff = saveSettings({ isNameSavingEnabled: false });
      await vi.waitFor(() => expect(conflicts.count).toBeGreaterThan(0));
      expect(deleteAllNames).not.toHaveBeenCalled();
      await heldSession.finish();

      expect((await turnedOff).statusCode).toBe(200);
      await expect(findSubject(heldSession.subjectId)).resolves.toMatchObject({
        dateOfBirth: ADA.dateOfBirth,
        firstName: null
      });
      await expect(isNameSavingEnabled()).resolves.toBe(false);
    });

    it('should save no name when the deletion was first', async () => {
      const subjectNamesService = this.app.get(SubjectNamesService);
      const deleteAllNames = subjectNamesService.deleteAllNames.bind(subjectNamesService);
      const [written, resumed] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
      vi.spyOn(subjectNamesService, 'deleteAllNames').mockImplementationOnce(async (transaction) => {
        const result = await deleteAllNames(transaction);
        written.resolve();
        await resumed.promise;
        return result;
      });

      const turnedOff = saveSettings({ isNameSavingEnabled: false });
      await written.promise;
      const conflicts = countWriteConflicts();
      const id = nameHash();
      const session = startSession(groupIds[0], { ...ADA, id });
      await vi.waitFor(() => expect(conflicts.count).toBeGreaterThan(0));
      resumed.resolve();

      expect((await turnedOff).statusCode).toBe(200);
      expect((await session).subject).toMatchObject({ firstName: null, lastName: null });
      await expect(findSubject(id)).resolves.toMatchObject({ dateOfBirth: ADA.dateOfBirth, firstName: null });
    });
  });

  describe('turning it on', () => {
    const subjects: { existing: $CreateSubjectData; new: $CreateSubjectData } = {
      existing: { ...ADA, id: nameHash() },
      new: { ...ADA, id: nameHash() }
    };

    beforeAll(async () => {
      await saveSettings({ isNameSavingEnabled: false });
      await startSession(groupIds[0], subjects.existing);
    });

    beforeEach(async () => {
      await saveSettings({ isNameSavingEnabled: true });
    });

    it('should save the names of subjects created afterwards', async () => {
      await startSession(groupIds[0], subjects.new);
      await expect(findSubject(subjects.new.id)).resolves.toMatchObject({ firstName: 'Ada', lastName: 'Lovelace' });
    });

    // Each writes the setup document, so all but one of those running at once conflict.
    it('should save the name of every subject when many sessions start at once', async () => {
      const started = Array.from({ length: 10 }, () => startSession(groupIds[0], { ...ADA, id: nameHash() }));
      const names = (await Promise.all(started)).map((session) => session.subject?.firstName);
      expect(names).toStrictEqual(started.map(() => 'Ada'));
    });

    // An API client can create a subject without the group prefix the form gives an id, so choosing the
    // suggestion would create a second one.
    it('should not suggest the custom id of a subject with every detail saved, as before', async () => {
      const [groupedId, defaultGroupId] = [randomUUID(), `root$${randomUUID()}`];
      await startSession(groupIds[0], { ...ADA, id: groupedId });
      await startSession(null, { ...ADA, id: defaultGroupId });
      const suggest = async (path: string) => {
        const url = `/v1/subjects/${path}/custom-ids`;
        return (await inject({ headers: adminHeaders, method: 'GET', url })).json<string[]>();
      };
      expect(await suggest(`groups/${groupIds[0]}`)).not.toContain(groupedId);
      expect(await suggest('default-group')).not.toContain(defaultGroupId);
    });

    // Its name is what kept it out of the suggestions above, so the form checks that it can submit each id.
    it('should list the unprefixed custom id of such a subject once its name is deleted', async () => {
      const id = randomUUID();
      await startSession(groupIds[0], { ...ADA, id });
      await saveSettings({ isNameSavingEnabled: false });
      const url = `/v1/subjects/groups/${groupIds[0]}/custom-ids`;
      const customIds = await inject({ headers: adminHeaders, method: 'GET', url });
      expect(customIds.json()).toContain(id);
    });

    it('should give no name to a subject who already exists when it is typed again', async () => {
      await expect(isNameSavingEnabled()).resolves.toBe(true);
      const session = await startSession(groupIds[1], subjects.existing);
      expect(session.subject satisfies null | Subject).toMatchObject({ firstName: null, lastName: null });
    });
  });
});
