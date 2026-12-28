import { afterEach, describe, expect, it, vi } from 'vitest';

import { isClosedToSubmissions, isClosedToVisitors, resolveAssignmentStatus } from '../assignment-expiry';

const EXPIRES_AT = '2026-03-01T04:59:59.999Z';

const expiry = { expiresAt: new Date(EXPIRES_AT), expiryTimeZone: 'America/Toronto' };

const setTime = (now: string) => vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });

describe('isClosedToVisitors', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['2026-03-01T04:59:59.998Z', false],
    [EXPIRES_AT, true]
  ])('should close the link at its expiry: at %s, %s', (now, isClosed) => {
    setTime(now);
    expect(isClosedToVisitors(expiry)).toBe(isClosed);
  });
});

describe('isClosedToSubmissions', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['2026-03-01T06:59:59.998Z', false],
    ['2026-03-01T06:59:59.999Z', true]
  ])('should leave a page already open two hours to submit: at %s, %s', (now, isClosed) => {
    setTime(now);
    expect(isClosedToSubmissions(expiry)).toBe(isClosed);
  });
});

describe('resolveAssignmentStatus', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['2026-03-01T07:00:59.998Z', 'OUTSTANDING'],
    ['2026-03-01T07:00:59.999Z', 'EXPIRED']
  ])(
    'should report the expiry a minute after the last submission is accepted, so the API deletes nothing being stored: at %s, %s',
    (now, status) => {
      setTime(now);
      expect(resolveAssignmentStatus({ ...expiry, status: 'OUTSTANDING' })).toBe(status);
    }
  );

  it('should report a completed assignment as complete however late it is, so its answers are imported', () => {
    setTime('2027-01-01T00:00:00Z');
    expect(resolveAssignmentStatus({ ...expiry, status: 'COMPLETE' })).toBe('COMPLETE');
  });
});
