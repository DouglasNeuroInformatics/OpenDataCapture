import { DEFAULT_ACTIVE_LANGUAGES, LANGUAGES } from '@opendatacapture/schemas/core';
import type { $UpdateSetupStateData } from '@opendatacapture/schemas/setup';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

// Its own address, so this login never counts against another suite's throttling budget.
const LOGIN_ADDRESS = '192.0.2.112';

// `schema.prisma` lists the interface languages by hand, and Prisma refuses one missing from it only when
// a document is written, so the service's unit tests, which mock the model, cannot show it.
export default defineSuite('interface languages', function () {
  let headers: { authorization: string };

  const updateSetupState = (payload: $UpdateSetupStateData) => {
    return this.app.inject({ headers, method: 'PATCH', payload, url: '/v1/setup' });
  };

  const getSetupState = async () => {
    return (await this.app.inject({ method: 'GET', url: '/v1/setup' })).json<object>();
  };

  beforeAll(async () => {
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username: 'admin' },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(200);
    headers = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
  });

  afterAll(async () => {
    await updateSetupState({ activeLanguages: DEFAULT_ACTIVE_LANGUAGES, branding: null });
  });

  it('should let an instance offer every interface language', async () => {
    expect((await updateSetupState({ activeLanguages: [...LANGUAGES] })).statusCode).toBe(200);
    await expect(getSetupState()).resolves.toMatchObject({ activeLanguages: LANGUAGES });
  });

  it('should store login page text in every interface language, so saving it neither fails nor loses one', async () => {
    const text = Object.fromEntries(LANGUAGES.map((language) => [language, `Clinic (${language})`]));
    const branding = {
      instanceDetails: text,
      instanceName: text,
      instanceTagline: text,
      resourceLinks: [{ href: 'https://example.org', label: text }]
    };
    expect((await updateSetupState({ branding })).statusCode).toBe(200);
    await expect(getSetupState()).resolves.toMatchObject({ branding });
  });
});
