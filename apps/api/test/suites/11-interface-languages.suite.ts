import { LANGUAGES } from '@opendatacapture/schemas/core';
import type { $UpdateSetupStateData } from '@opendatacapture/schemas/setup';
import { expect, it } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

// Its own address, so this login never counts against another suite's throttling budget.
const LOGIN_ADDRESS = '192.0.2.112';

// The compiler does not notice a language missing from `type LocalizedString` in `schema.prisma`. Prisma refuses
// it only when a document is written, so the service's unit tests, which mock the model, cannot show it either.
export default defineSuite('interface languages', function () {
  it('should store login page text in every interface language, so saving it neither fails nor loses one', async () => {
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: PASSWORD, username: 'admin' },
      remoteAddress: LOGIN_ADDRESS,
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(200);
    const headers = { authorization: `Bearer ${login.json<{ accessToken: string }>().accessToken}` };
    const updateSetupState = (payload: $UpdateSetupStateData) => {
      return this.app.inject({ headers, method: 'PATCH', payload, url: '/v1/setup' });
    };

    const text = Object.fromEntries(LANGUAGES.map((language) => [language, `Clinic (${language})`]));
    const branding = {
      instanceDetails: text,
      instanceName: text,
      instanceTagline: text,
      resourceLinks: [{ href: 'https://example.org', label: text }]
    };
    expect((await updateSetupState({ branding })).statusCode).toBe(200);
    const setup = await this.app.inject({ method: 'GET', url: '/v1/setup' });
    expect(setup.json()).toMatchObject({ branding });

    expect((await updateSetupState({ branding: null })).statusCode).toBe(200);
  });
});
