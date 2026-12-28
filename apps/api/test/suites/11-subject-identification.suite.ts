import { randomBytes, randomUUID } from 'node:crypto';

import { PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { $SubjectIdentificationCounts } from '@opendatacapture/schemas/subject-identification';
import type { SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import { beforeAll, describe, expect, it } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';

import { defineSuite } from '../helpers';

type AuthHeaders = { authorization: string };

const PASSWORD = 'DataCapture2025_Test';

// Its own address, so these logins never count against another suite's throttling budget.
const LOGIN_ADDRESS = '192.0.2.111';

const BUILT_IN_METHODS = ['CUSTOM_ID', 'PERSONAL_INFO'];

const definition = {
  fields: [
    { label: { en: 'Animal ID' }, pattern: '[A-Z]{2}[0-9]+' },
    { label: { en: 'Cage' }, pattern: '[0-9]+' }
  ],
  label: { en: 'Animal information' }
};

export default defineSuite('subject identification', function () {
  let adminHeaders: AuthHeaders;
  let standardHeaders: AuthHeaders;
  let groupId: string;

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

  const getSettings = async (headers: AuthHeaders) => {
    const response = await this.app.inject({ headers, method: 'GET', url: '/v1/subjects/identification/settings' });
    expect(response.statusCode).toBe(200);
    return response.json<SubjectIdentificationSettings>();
  };

  const putSettings = (headers: AuthHeaders, payload: object) => {
    return this.app.inject({ headers, method: 'PUT', payload, url: '/v1/subjects/identification/settings' });
  };

  const requestSession = (subjectId: string, customFieldsRevision?: string) => {
    return this.app.inject({
      headers: standardHeaders,
      method: 'POST',
      payload: { customFieldsRevision, date: new Date(), groupId, subjectData: { id: subjectId }, type: 'IN_PERSON' },
      url: '/v1/sessions'
    });
  };

  const startSession = async (subjectId: string, customFieldsRevision?: string) => {
    expect((await requestSession(subjectId, customFieldsRevision)).statusCode).toBe(201);
  };

  const readRevision = async () => (await getSettings(standardHeaders)).customFields!.revision;

  const hexDigest = () => randomBytes(32).toString('hex');

  beforeAll(async () => {
    adminHeaders = await login('admin');
    const group = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: { name: `Identification ${randomUUID()}`, type: 'RESEARCH' },
      url: '/v1/groups'
    });
    expect(group.statusCode).toBe(201);
    groupId = group.json<{ id: string }>().id;
    const username = `identification-${randomUUID()}`;
    const user = await this.app.inject({
      headers: adminHeaders,
      method: 'POST',
      payload: {
        basePermissionLevel: 'STANDARD',
        firstName: 'Identification',
        groupIds: [groupId],
        lastName: 'User',
        password: PASSWORD,
        username
      },
      url: '/v1/users'
    });
    expect(user.statusCode).toBe(201);
    standardHeaders = await login(username);
  });

  describe('before any definition', () => {
    it('should report no definition, unlocked', async () => {
      await expect(getSettings(adminHeaders)).resolves.toStrictEqual({
        customFields: null,
        isCustomFieldsLocked: false,
        isNameSavingEnabled: false,
        offeredMethods: BUILT_IN_METHODS
      });
    });
  });

  describe('PUT /v1/subjects/identification/settings', () => {
    it('should refuse anyone but an administrator', async () => {
      expect(
        (
          await putSettings(standardHeaders, {
            customFields: definition,
            expectedIsCustomFieldsLocked: false,
            offeredMethods: BUILT_IN_METHODS
          })
        ).statusCode
      ).toBe(403);
    });

    it('should store the definition with a salt and iteration count of the server’s choosing', async () => {
      const response = await putSettings(adminHeaders, {
        customFields: definition,
        expectedIsCustomFieldsLocked: false,
        offeredMethods: BUILT_IN_METHODS
      });
      expect(response.statusCode).toBe(200);
      const { customFields } = response.json<SubjectIdentificationSettings>();
      expect(customFields).toMatchObject({ ...definition, iterations: 600_000 });
      expect(customFields?.salt).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should remove a definition no subject has been identified with, and take a new one', async () => {
      const save = async (customFields: null | typeof definition) => {
        const update = { customFields, expectedIsCustomFieldsLocked: false, offeredMethods: BUILT_IN_METHODS };
        return (await putSettings(adminHeaders, update)).json<SubjectIdentificationSettings>().customFields;
      };
      await expect(save(null)).resolves.toBeNull();
      await expect(save(definition)).resolves.toMatchObject(definition);
    });

    // A group named "cf lab" scopes its custom ids as `cf_lab$…`, which starts as a custom-fields id does.
    it('should not lock the definition for a custom id that only starts like a custom-fields id', async () => {
      await startSession(`cf_lab$${randomUUID()}`);
      await expect(getSettings(adminHeaders)).resolves.toMatchObject({ isCustomFieldsLocked: false });
    });
  });

  describe('offered methods', () => {
    it('should refuse to offer custom fields that are not defined', async () => {
      const response = await putSettings(adminHeaders, {
        customFields: null,
        expectedIsCustomFieldsLocked: false,
        offeredMethods: ['CUSTOM_ID', 'CUSTOM_FIELDS']
      });
      expect(response.statusCode).toBe(400);
    });

    it('should offer custom fields once they are defined and ticked', async () => {
      const response = await putSettings(adminHeaders, {
        customFields: definition,
        expectedIsCustomFieldsLocked: false,
        offeredMethods: ['CUSTOM_FIELDS', 'CUSTOM_ID', 'PERSONAL_INFO']
      });
      expect(response.json<SubjectIdentificationSettings>().offeredMethods).toStrictEqual([
        'CUSTOM_ID',
        'PERSONAL_INFO',
        'CUSTOM_FIELDS'
      ]);
    });
  });

  describe('POST /v1/sessions with an id derived from the custom fields', () => {
    it('should refuse an id derived before the fields were reordered, leaving them unlocked', async () => {
      const earlierRevision = await readRevision();
      const save = (fields: object[]) => {
        return putSettings(adminHeaders, {
          customFields: { ...definition, fields },
          expectedIsCustomFieldsLocked: false,
          offeredMethods: BUILT_IN_METHODS
        });
      };
      expect((await save(definition.fields.toReversed())).statusCode).toBe(200);

      const response = await requestSession(`cf_${hexDigest()}`, earlierRevision);

      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: 'CUSTOM_FIELDS_CHANGED' });
      await expect(getSettings(adminHeaders)).resolves.toMatchObject({ isCustomFieldsLocked: false });
      expect((await save(definition.fields)).statusCode).toBe(200);
    });

    it('should refuse an id sent without the revision it was derived from', async () => {
      expect((await requestSession(`cf_${hexDigest()}`)).statusCode).toBe(409);
    });
  });

  describe('GET /v1/subjects/identification/counts', () => {
    const getCounts = (headers: AuthHeaders) => {
      return this.app.inject({ headers, method: 'GET', url: '/v1/subjects/identification/counts' });
    };

    it('should refuse anyone but an administrator', async () => {
      expect((await getCounts(standardHeaders)).statusCode).toBe(403);
    });

    // Every suite shares the database, so the counts are compared before and after rather than exactly.
    it('should count each subject under the method the shape of its id names', async () => {
      const before = $SubjectIdentificationCounts.parse((await getCounts(adminHeaders)).json());
      await startSession(hexDigest());
      await startSession(`Identification$${randomUUID()}`);
      await startSession(`cf_${hexDigest()}`, await readRevision());
      const after = $SubjectIdentificationCounts.parse((await getCounts(adminHeaders)).json());
      expect(after).toStrictEqual({
        CUSTOM_FIELDS: before.CUSTOM_FIELDS + 1,
        CUSTOM_ID: before.CUSTOM_ID + 1,
        PERSONAL_INFO: before.PERSONAL_INFO + 1
      });
    });
  });

  describe('GET /v1/subjects/identification/settings', () => {
    it('should serve the definition, salt included, to a user who only reads subjects', async () => {
      const settings = await getSettings(standardHeaders);
      expect(settings.customFields?.salt).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should never put the salt on the public setup route', async () => {
      const { customFields } = await getSettings(adminHeaders);
      const setup = await this.app.inject({ method: 'GET', url: '/v1/setup' });
      expect(setup.body).not.toContain(customFields!.salt);
    });
  });

  describe('once a subject has been identified with the fields', () => {
    let salt: string;

    beforeAll(async () => {
      salt = (await getSettings(adminHeaders)).customFields!.salt;
      await startSession(`cf_${'0'.repeat(64)}`, await readRevision());
    });

    it('should report the definition locked', async () => {
      await expect(getSettings(standardHeaders)).resolves.toMatchObject({ isCustomFieldsLocked: true });
    });

    it('should refuse a definition read before the lock, since its fields may have been reordered since', async () => {
      const reordered = { ...definition, fields: definition.fields.toReversed() };
      expect(
        (
          await putSettings(adminHeaders, {
            customFields: reordered,
            expectedIsCustomFieldsLocked: false,
            offeredMethods: BUILT_IN_METHODS
          })
        ).statusCode
      ).toBe(409);
    });

    it('should refuse to remove the definition', async () => {
      expect(
        (
          await putSettings(adminHeaders, {
            customFields: null,
            expectedIsCustomFieldsLocked: true,
            offeredMethods: BUILT_IN_METHODS
          })
        ).statusCode
      ).toBe(409);
    });

    it('should refuse to change the number of fields', async () => {
      const fewer = { ...definition, fields: definition.fields.slice(0, 1) };
      expect(
        (
          await putSettings(adminHeaders, {
            customFields: fewer,
            expectedIsCustomFieldsLocked: true,
            offeredMethods: BUILT_IN_METHODS
          })
        ).statusCode
      ).toBe(409);
    });

    it('should still accept corrected labels and patterns, keeping the salt and the sessions being started', async () => {
      const revision = await readRevision();
      const corrected = {
        fields: definition.fields.map((field) => ({ ...field, pattern: '[A-Z0-9]+' })),
        label: { en: 'Mouse information' }
      };
      const response = await putSettings(adminHeaders, {
        customFields: corrected,
        expectedIsCustomFieldsLocked: true,
        offeredMethods: BUILT_IN_METHODS
      });
      expect(response.statusCode).toBe(200);
      expect(response.json<SubjectIdentificationSettings>().customFields).toMatchObject({ ...corrected, salt });
      await startSession(`cf_${hexDigest()}`, revision);
    });

    // Last, since nothing gives a locked definition a revision again.
    it('should accept the empty revision that a definition saved before revisions existed is read with', async () => {
      await this.app.get<RuntimePrismaClient>(PRISMA_CLIENT_TOKEN).$runCommandRaw({
        update: 'SetupStateModel',
        updates: [{ multi: true, q: {}, u: { $unset: { 'subjectIdentificationSettings.customFields.revision': '' } } }]
      });
      await expect(readRevision()).resolves.toBe('');
      await startSession(`cf_${hexDigest()}`, '');
    });
  });
});
