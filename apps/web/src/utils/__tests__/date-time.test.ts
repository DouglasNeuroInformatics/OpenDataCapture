import { describe, expect, it, vi } from 'vitest';

import { dateBoundary, formatISODate, formatTimestamp } from '../date-time';

describe('dateBoundary', () => {
  it('should include every instant on the selected day in UTC', () => {
    expect(dateBoundary('2026-03-08', 'min', 'UTC')).toEqual(new Date('2026-03-08T00:00:00.000Z'));
    expect(dateBoundary('2026-03-08', 'max', 'UTC')).toEqual(new Date('2026-03-08T23:59:59.999Z'));
  });

  it('should use local day boundaries even on days with a daylight saving change', () => {
    expect(dateBoundary('2026-03-08', 'min', 'local')).toEqual(new Date(2026, 2, 8));
    expect(dateBoundary('2026-03-08', 'max', 'local')).toEqual(new Date(2026, 2, 8, 23, 59, 59, 999));
  });

  it('should remove a cleared bound', () => {
    expect(dateBoundary('', 'max', 'local')).toBeNull();
  });
});

describe('formatTimestamp', () => {
  it('should keep the full UTC timestamp by default, even at midnight', () => {
    expect(formatTimestamp(new Date('2026-01-01'))).toBe('2026-01-01T00:00:00.000Z');
  });

  it.each([
    [240, '2026-11-01T05:30:00.123Z', '2026-11-01T01:30:00.123-04:00'],
    [300, '2026-11-01T06:30:00.123Z', '2026-11-01T01:30:00.123-05:00'],
    [-345, '2026-01-31T23:12:34.567Z', '2026-02-01T04:57:34.567+05:45'],
    [0, '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000+00:00']
  ] as const)('should preserve the instant at a browser offset of %i minutes', (offset, utc, local) => {
    const date = new Date(utc);
    vi.spyOn(date, 'getTimezoneOffset').mockReturnValue(offset);
    expect(formatTimestamp(date, 'local')).toBe(local);
    expect(formatISODate(date, 'local')).toBe(local.slice(0, 10));
    expect(formatISODate(date, 'UTC')).toBe(utc.slice(0, 10));
  });
});
