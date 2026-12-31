import { describe, expect, it } from 'vitest';

import { $Env } from '../env.schema';

/** Every variable a test environment requires, as the raw strings `process.env` would hold. */
const testEnv = {
  GATEWAY_API_KEY: 'a'.repeat(32),
  GATEWAY_ENABLED: 'true',
  GATEWAY_REFRESH_INTERVAL: '10000',
  MONGO_URI: 'mongodb://localhost:27017',
  NODE_ENV: 'test',
  SECRET_KEY: 'b'.repeat(32)
};

const storageEnv = {
  STORAGE_ACCESS_KEY: 'access',
  STORAGE_BUCKET: 'bucket',
  STORAGE_ENABLED: 'true',
  STORAGE_ENDPOINT: 'http://localhost:9000',
  STORAGE_SECRET_KEY: 'secret'
};

const issueMessages = (input: { [key: string]: string }) => {
  return $Env.safeParse(input).error?.issues.map(({ message }) => message) ?? [];
};

describe('$Env', () => {
  it('should listen on port 80 when no dev server port is set, which is what the production container exposes', () => {
    expect($Env.parse(testEnv).API_PORT).toBe(80);
  });

  it('should listen on the dev server port when one is set', () => {
    expect($Env.parse({ ...testEnv, API_DEV_SERVER_PORT: '5500' }).API_PORT).toBe(5500);
  });

  it('should require a gateway site address in production, since assignment links are built from it', () => {
    expect(issueMessages({ ...testEnv, NODE_ENV: 'production' })).toContain(
      'GATEWAY_SITE_ADDRESS must be defined in production'
    );
  });

  it('should accept a production environment that defines the gateway site address', () => {
    const result = $Env.safeParse({
      ...testEnv,
      GATEWAY_SITE_ADDRESS: 'https://gateway.example.org',
      NODE_ENV: 'production'
    });
    expect(result.success).toBe(true);
  });

  it('should require a dev server port in development, since the dev proxy targets it', () => {
    expect(issueMessages({ ...testEnv, NODE_ENV: 'development' })).toContain(
      'API_DEV_SERVER_PORT must be defined in development'
    );
  });

  it('should accept a development environment that defines the dev server port', () => {
    expect($Env.safeParse({ ...testEnv, API_DEV_SERVER_PORT: '5500', NODE_ENV: 'development' }).success).toBe(true);
  });

  it('should accept enabled storage when every required storage variable is set', () => {
    expect($Env.safeParse({ ...testEnv, ...storageEnv }).success).toBe(true);
  });

  it('should name each storage variable missing while storage is enabled, so startup reports all of them at once', () => {
    const issues = $Env.safeParse({ ...testEnv, STORAGE_ENABLED: 'true' }).error?.issues ?? [];
    expect(issues.map(({ path }) => path)).toStrictEqual([
      ['STORAGE_ACCESS_KEY'],
      ['STORAGE_BUCKET'],
      ['STORAGE_ENDPOINT'],
      ['STORAGE_SECRET_KEY']
    ]);
  });

  it('should not require storage variables while storage is disabled', () => {
    expect($Env.safeParse({ ...testEnv, STORAGE_ENABLED: 'false' }).success).toBe(true);
  });

  it('should check passwords against known breaches unless it is turned off, so a deployment is protected by default', () => {
    expect($Env.parse(testEnv).PASSWORD_BREACH_CHECK_ENABLED).toBe(true);
    expect($Env.parse({ ...testEnv, PASSWORD_BREACH_CHECK_ENABLED: 'false' }).PASSWORD_BREACH_CHECK_ENABLED).toBe(
      false
    );
  });

  it('should keep the password pepper it inherits from libnest, which configures the password hash from it', () => {
    expect($Env.parse({ ...testEnv, HASH_PEPPER: 'c'.repeat(64) }).HASH_PEPPER).toBe('c'.repeat(64));
  });

  it('should refuse a password pepper shorter than 32 characters, so a weak one stops startup', () => {
    expect($Env.safeParse({ ...testEnv, HASH_PEPPER: 'c'.repeat(31) }).success).toBe(false);
  });

  it('should refuse a password pepper equal to SECRET_KEY, so one leaked value does not expose both', () => {
    expect(issueMessages({ ...testEnv, HASH_PEPPER: testEnv.SECRET_KEY })).toStrictEqual([
      'HASH_PEPPER must not be the same value as SECRET_KEY'
    ]);
  });

  it('should start without a setup token, which an instance set up before it existed does not have', () => {
    expect($Env.parse(testEnv).SETUP_TOKEN).toBeUndefined();
  });

  it('should refuse a setup token shorter than 32 characters, since the setup route is public and could be guessed at', () => {
    expect($Env.safeParse({ ...testEnv, SETUP_TOKEN: 'd'.repeat(31) }).success).toBe(false);
    expect($Env.parse({ ...testEnv, SETUP_TOKEN: 'd'.repeat(32) }).SETUP_TOKEN).toBe('d'.repeat(32));
  });

  it('should end an interactive sign-in after 15 idle minutes and any sign-in after 12 hours unless told otherwise', () => {
    expect($Env.parse(testEnv)).toMatchObject({ AUTH_ABSOLUTE_TIMEOUT_HOURS: 12, AUTH_IDLE_TIMEOUT_MINUTES: 15 });
  });

  it('should accept limits tighter than the defaults', () => {
    expect($Env.parse({ ...testEnv, AUTH_ABSOLUTE_TIMEOUT_HOURS: '8', AUTH_IDLE_TIMEOUT_MINUTES: '5' })).toMatchObject({
      AUTH_ABSOLUTE_TIMEOUT_HOURS: 8,
      AUTH_IDLE_TIMEOUT_MINUTES: 5
    });
  });

  it.each(['61', '4', '7.5'])(
    'should refuse an idle limit of %s minutes, so no token outlives the hour one lasted before renewal existed',
    (AUTH_IDLE_TIMEOUT_MINUTES) => {
      expect($Env.safeParse({ ...testEnv, AUTH_IDLE_TIMEOUT_MINUTES }).success).toBe(false);
    }
  );

  it.each(['13', '0'])(
    'should refuse an absolute limit of %s hours, which is outside what a stolen token is allowed to be renewed for',
    (AUTH_ABSOLUTE_TIMEOUT_HOURS) => {
      expect($Env.safeParse({ ...testEnv, AUTH_ABSOLUTE_TIMEOUT_HOURS }).success).toBe(false);
    }
  );
});
