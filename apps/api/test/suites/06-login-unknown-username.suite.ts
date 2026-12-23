import { CryptoService } from '@douglasneuroinformatics/libnest';
import { beforeAll, expect, it, onTestFinished, vi } from 'vitest';

import { defineSuite } from '../helpers';

const PASSWORD = 'DataCapture2025_Test';

/** A client address of its own through the bundled Caddy, so these logins count apart from every other suite's. */
const VIA_CADDY = { headers: { 'x-forwarded-for': '203.0.113.130' }, remoteAddress: '172.18.0.5' };

export default defineSuite('login with an unknown username', function () {
  const login = (username: string, password: string) => {
    return this.app.inject({ ...VIA_CADDY, method: 'POST', payload: { password, username }, url: '/v1/auth/login' });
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

  it('should verify an unknown username against a hash in the format stored for a user, since a malformed one is refused with no key derivation', async () => {
    const comparePassword = vi.spyOn(this.app.get(CryptoService), 'comparePassword');
    onTestFinished(() => comparePassword.mockRestore());
    expect((await login('no-such-user', PASSWORD)).statusCode).toBe(401);
    expect(comparePassword).toHaveBeenCalledExactlyOnceWith(
      PASSWORD,
      expect.stringMatching(/^v2\$[0-9a-f]{128}\$[0-9a-f]{32}$/)
    );
  });
});
