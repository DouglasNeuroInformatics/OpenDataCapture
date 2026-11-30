import { beforeAll, expect, it } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

export default defineSuite('login with an unknown username', function () {
  const login = (username: string, password: string) => {
    return this.app.inject({ method: 'POST', payload: { password, username }, url: '/v1/auth/login' });
  };

  beforeAll(async () => {
    expect((await login('admin', PASSWORD)).statusCode).toBe(200);
  });

  it('should answer an unknown username exactly as it answers a wrong password, so the response cannot reveal which usernames exist', async () => {
    const wrongPassword = await login('admin', `Wrong_${PASSWORD}`);
    const unknownUsername = await login('no-such-user', PASSWORD);
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownUsername.statusCode).toBe(401);
    expect(unknownUsername.body).toBe(wrongPassword.body);
  });
});
