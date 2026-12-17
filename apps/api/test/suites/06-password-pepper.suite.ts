import { ConfigService, CryptoService, PRISMA_CLIENT_TOKEN } from '@douglasneuroinformatics/libnest';
import { beforeAll, expect, it } from 'vitest';

import type { RuntimePrismaClient } from '@/core/prisma';

import { defineSuite } from '../helpers';

const USERNAME = 'before.pepper';

const PASSWORD = 'DataCapture2025_Test';

/** A client address of its own through the bundled Caddy, so these logins count apart from every other suite's. */
const VIA_CADDY = { headers: { 'x-forwarded-for': '203.0.113.120' }, remoteAddress: '172.18.0.5' };

export default defineSuite('password pepper', function () {
  const prisma = () => this.app.get<RuntimePrismaClient>(PRISMA_CLIENT_TOKEN);

  const login = (password: string) => {
    return this.app.inject({
      ...VIA_CADDY,
      method: 'POST',
      payload: { password, username: USERNAME },
      url: '/v1/auth/login'
    });
  };

  const storedHash = async () => {
    const user = await prisma().user.findFirstOrThrow({
      omit: { hashedPassword: false },
      where: { username: USERNAME }
    });
    return user.hashedPassword;
  };

  // Writes past the API, as an instance stored a password before HASH_PEPPER was set: the key
  // derivation libnest's CryptoModule configures, minus the pepper.
  beforeAll(async () => {
    const configService = this.app.get<ConfigService>(ConfigService);
    const unpeppered = new CryptoService({
      pbkdf2Params: { iterations: configService.get('DANGEROUSLY_DISABLE_PBKDF2_ITERATION') ? 1 : 100_000 },
      secretKey: configService.getOrThrow('SECRET_KEY')
    });
    await prisma().user.create({
      data: {
        additionalPermissions: [],
        basePermissionLevel: 'STANDARD',
        firstName: 'Before',
        hashedPassword: await unpeppered.hashPassword(PASSWORD),
        lastName: 'Pepper',
        username: USERNAME
      }
    });
  });

  it('should leave a hash written without the pepper as it was after a wrong password', async () => {
    const before = await storedHash();
    expect(before).toMatch(/^[0-9a-f]{128}\$[0-9a-f]{32}$/);
    expect((await login(`Wrong_${PASSWORD}`)).statusCode).toBe(401);
    expect(await storedHash()).toBe(before);
  });

  it('should store a peppered hash in its place once the password is proven at sign-in', async () => {
    expect((await login(PASSWORD)).statusCode).toBe(200);
    expect(await storedHash()).toMatch(/^v2\$[0-9a-f]{128}\$[0-9a-f]{32}$/);
  });

  it('should sign in against the peppered hash it stored', async () => {
    const peppered = await storedHash();
    expect((await login(PASSWORD)).statusCode).toBe(200);
    expect(await storedHash()).toBe(peppered);
  });
});
