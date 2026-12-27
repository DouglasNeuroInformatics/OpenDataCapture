import { DEFAULT_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/assignment';
import { MAX_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/setup';
import { describe, expect, it } from 'vitest';

import { getDefaultExpiryDay, parseDurationDays } from '../assignment-duration';
import { localDayFromToday } from '../date-time';

describe('parseDurationDays', () => {
  it.each(['1', '45', String(MAX_ASSIGNMENT_DURATION_DAYS)])('should accept the whole-day count %s', (raw) => {
    expect(parseDurationDays(raw)).toBe(Number(raw));
  });

  it.each(['', '   ', 'abc', '0', '-1', '1.5', String(MAX_ASSIGNMENT_DURATION_DAYS + 1)])(
    'should reject the invalid input %j',
    (raw) => {
      expect(parseDurationDays(raw)).toBeNull();
    }
  );
});

describe('getDefaultExpiryDay', () => {
  it('should apply the configured instance default when set', () => {
    expect(getDefaultExpiryDay(45)).toBe(localDayFromToday(45));
  });

  it.each([null, undefined])('should fall back to the built-in default when %s', (configured) => {
    expect(getDefaultExpiryDay(configured)).toBe(localDayFromToday(DEFAULT_ASSIGNMENT_DURATION_DAYS));
  });
});
