import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_COLLECTED_FILTER,
  matchesCollectedFilter,
  presetMinDate,
  selectCollectedPreset
} from '@/utils/collected-filter';

const daysAgo = (count: number) => new Date(Date.now() - count * 24 * 60 * 60 * 1000);

describe('presetMinDate', () => {
  it('should leave the window open at both ends for any time, so nothing is excluded by default', () => {
    expect(presetMinDate('all')).toBeNull();
  });

  // `custom` means the user owns the bounds, so the preset itself contributes none.
  it('should contribute no lower bound for a custom window', () => {
    expect(presetMinDate('custom')).toBeNull();
  });

  it.each(['pastWeek', 'pastMonth', 'pastThreeMonths', 'pastSixMonths', 'pastYear', 'pastTwoYears'] as const)(
    'should put the %s lower bound in the past',
    (preset) => {
      expect(presetMinDate(preset)!.getTime()).toBeLessThan(Date.now());
    }
  );

  it('should keep the selected clock time across a daylight saving change', () => {
    vi.useFakeTimers({ now: new Date('2026-03-09T13:00:00Z'), toFake: ['Date'] });
    try {
      expect(presetMinDate('pastWeek', 'UTC')).toEqual(new Date('2026-03-02T13:00:00Z'));
      vi.setSystemTime(new Date(2026, 2, 9, 9));
      expect(presetMinDate('pastWeek', 'local')).toEqual(new Date(2026, 2, 2, 9));
      expect(presetMinDate('pastMonth', 'local')).toEqual(new Date(2026, 1, 9, 9));
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['pastMonth', '2026-03-31', '2026-02-28'],
    ['pastThreeMonths', '2026-05-31', '2026-02-28'],
    ['pastMonth', '2024-03-31', '2024-02-29'],
    ['pastYear', '2024-02-29', '2023-02-28']
  ] as const)('should stop at the end of a shorter month, so %s from %s starts on %s', (preset, today, expected) => {
    vi.useFakeTimers({ now: new Date(`${today}T12:20:00Z`), toFake: ['Date'] });
    try {
      expect(presetMinDate(preset, 'UTC')).toEqual(new Date(`${expected}T12:20:00Z`));
      vi.setSystemTime(new Date(`${today}T12:20:00`));
      expect(presetMinDate(preset, 'local')).toEqual(new Date(`${expected}T12:20:00`));
    } finally {
      vi.useRealTimers();
    }
  });

  it('should order the windows so a longer one reaches further back', () => {
    expect(presetMinDate('pastWeek')!.getTime()).toBeGreaterThan(presetMinDate('pastYear')!.getTime());
  });
});

describe('matchesCollectedFilter', () => {
  it('should admit a date inside the window', () => {
    expect(matchesCollectedFilter(daysAgo(2), { max: null, min: daysAgo(7), preset: 'pastWeek' })).toBe(true);
  });

  it('should reject a date before the lower bound', () => {
    expect(matchesCollectedFilter(daysAgo(30), { max: null, min: daysAgo(7), preset: 'pastWeek' })).toBe(false);
  });

  it('should reject a date after the upper bound', () => {
    expect(matchesCollectedFilter(daysAgo(1), { max: daysAgo(7), min: null, preset: 'custom' })).toBe(false);
  });

  // A row with nothing collected has no date to compare, so only an open window can keep it.
  it('should keep a row with no date only while the window is any time', () => {
    expect(matchesCollectedFilter(null, DEFAULT_COLLECTED_FILTER)).toBe(true);
    expect(matchesCollectedFilter(null, { max: null, min: daysAgo(7), preset: 'pastWeek' })).toBe(false);
  });
});

describe('selectCollectedPreset', () => {
  it('should let a preset own both bounds, so an earlier custom window does not linger', () => {
    const previous = { max: daysAgo(1), min: daysAgo(90), preset: 'custom' } as const;
    const next = selectCollectedPreset('pastWeek', previous);
    expect(next.max).toBeNull();
    expect(next.min).toStrictEqual(expect.any(Date));
  });

  // Switching to custom seeds the dates from the window already on screen, so the inputs open as a
  // nudge rather than blank.
  it('should seed a custom window from the preset it replaces', () => {
    const next = selectCollectedPreset('custom', DEFAULT_COLLECTED_FILTER);
    expect(next.preset).toBe('custom');
    expect(next.min).toBe(presetMinDate('all'));
  });

  it('should admit earlier records on the minimum day when switching to a custom range', () => {
    const previous = { max: null, min: new Date('2026-01-15T15:00:00Z'), preset: 'pastWeek' } as const;
    const custom = selectCollectedPreset('custom', previous, 'UTC');
    expect(matchesCollectedFilter(new Date('2026-01-15T09:00:00Z'), custom)).toBe(true);
  });

  it('should keep the bounds the user typed while the window stays custom', () => {
    const previous = { max: daysAgo(1), min: daysAgo(30), preset: 'custom' } as const;
    expect(selectCollectedPreset('custom', previous)).toStrictEqual(previous);
  });
});
