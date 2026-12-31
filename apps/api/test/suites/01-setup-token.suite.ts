import { expect, it } from 'vitest';

import { defineSuite } from '../helpers';

// Runs while the instance is not set up, which `02-user-permissions.suite.ts` does with the right token.
export default defineSuite('setup token', function () {
  it('should refuse to set up a fresh instance for a request with a wrong token, creating no administrator', async () => {
    const admin = { firstName: 'Admin', lastName: 'User', password: 'DataCapture2025_Test', username: 'refused' };

    const setup = await this.app.inject({
      method: 'POST',
      payload: { admin, enableExperimentalFeatures: false, initDemo: false, setupToken: 'not-the-setup-token' },
      url: '/v1/setup'
    });

    expect(setup.statusCode).toBe(403);
    expect(setup.json()).toMatchObject({ code: 'SETUP_TOKEN_INCORRECT' });
    const state = await this.app.inject({ method: 'GET', url: '/v1/setup' });
    expect(state.json()).toMatchObject({ isSetup: false });
    const login = await this.app.inject({
      method: 'POST',
      payload: { password: admin.password, username: admin.username },
      url: '/v1/auth/login'
    });
    expect(login.statusCode).toBe(401);
  });
});
