import { $CreateAssignmentData } from '@opendatacapture/schemas/assignment';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getExpiryDay, toAssignmentExpiry } from '../assignment-expiry';

const TORONTO_EXPIRY = { expiresAt: new Date('2030-01-16T04:59:59.999Z'), expiryTimeZone: 'America/Toronto' };
const TOKYO_EXPIRY = { expiresAt: new Date('2030-01-15T14:59:59.999Z'), expiryTimeZone: 'Asia/Tokyo' };

const READER_TIME_ZONES = ['Pacific/Honolulu', 'America/Toronto', 'UTC', 'Asia/Tokyo', 'Pacific/Kiritimati'];

describe('toAssignmentExpiry', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['west of UTC', 'America/Toronto', '2030-01-15', '2030-01-16T04:59:59.999Z'],
    ['east of UTC', 'Asia/Tokyo', '2030-01-15', '2030-01-15T14:59:59.999Z'],
    ['on the day the clocks go forward', 'America/Toronto', '2030-03-10', '2030-03-11T03:59:59.999Z'],
    ['on the day the clocks go back', 'America/Toronto', '2030-11-03', '2030-11-04T04:59:59.999Z'],
    ['where midnight is when the clocks go back', 'America/Santiago', '2027-04-03', '2027-04-04T03:59:59.999Z']
  ])('should end with the chosen day %s, and name the time zone', (_, timeZone, day, expiresAt) => {
    vi.stubEnv('TZ', timeZone);
    expect(toAssignmentExpiry(day)).toEqual({ expiresAt: new Date(expiresAt), expiryTimeZone: timeZone });
    expect(getExpiryDay(toAssignmentExpiry(day))).toBe(day);
  });

  it('should end with the chosen day on a computer whose zone is named by its rules, and store a city that keeps them', () => {
    vi.stubEnv('TZ', 'EST5EDT');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('EST5EDT');
    expect(toAssignmentExpiry('2030-01-15')).toEqual({
      expiresAt: new Date('2030-01-16T04:59:59.999Z'),
      expiryTimeZone: 'America/New_York'
    });
  });

  it.each([
    ['no name', 'XYZ5', undefined],
    ['an offset', 'GMT+5', '+05:00'],
    ['an unknown zone', 'Etc/Unknown', 'Etc/Unknown']
  ])('should end with the chosen day in UTC and store no zone where the browser reports %s', (_, host, reported) => {
    vi.stubEnv('TZ', host);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(reported);
    const expiry = toAssignmentExpiry('2030-01-15');
    expect(expiry).toEqual({ expiresAt: new Date('2030-01-15T23:59:59.999Z') });
    expect(getExpiryDay(expiry)).toBe('2030-01-15');
  });

  it.each(['Etc/GMT+12', 'America/Toronto', 'UTC', 'Asia/Tokyo', 'Pacific/Kiritimati'])(
    'should store the last day a form accepts as a date the API can read, and show it as chosen, in %s',
    (timeZone) => {
      vi.stubEnv('TZ', timeZone);
      const expiry = toAssignmentExpiry('9999-12-31');
      expect($CreateAssignmentData.shape.expiresAt.safeParse(expiry.expiresAt.toISOString()).success).toBe(true);
      expect(getExpiryDay(expiry)).toBe('9999-12-31');
    }
  );
});

describe('getExpiryDay', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should fall back to the UTC day for a time zone this browser does not know, rather than fail the whole table', () => {
    expect(getExpiryDay({ ...TORONTO_EXPIRY, expiryTimeZone: 'America/Not_Created_Yet' })).toBe('2030-01-16');
  });

  it.each(READER_TIME_ZONES)('should give a reader in %s the day that was picked', (timeZone) => {
    vi.stubEnv('TZ', timeZone);
    expect([TORONTO_EXPIRY, TOKYO_EXPIRY].map(getExpiryDay)).toEqual(['2030-01-15', '2030-01-15']);
  });

  it.each(READER_TIME_ZONES)(
    'should give a reader in %s the UTC day of an assignment stored without a time zone',
    (timeZone) => {
      vi.stubEnv('TZ', timeZone);
      const days = ['2030-01-15T00:00:00.000Z', '2030-01-15T23:59:59.999Z'].map((expiresAt) => {
        return getExpiryDay({ expiresAt: new Date(expiresAt), expiryTimeZone: null });
      });
      expect(days).toEqual(['2030-01-15', '2030-01-15']);
    }
  );
});
