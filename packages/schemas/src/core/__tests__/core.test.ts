import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';

import {
  $CollectionDate,
  $DateLike,
  $GroupScopableSubjectName,
  $Json,
  $LicenseIdentifier,
  $ObjectId,
  $RegexString,
  $TimeZone,
  $UserPermission,
  isGrantablePermission,
  resolveActiveLanguage,
  resolveTimeZone,
  toInstrumentAuthoringLanguage
} from '../core.js';

describe('$DateLike', () => {
  it('should accept a Date, returning the same instant', () => {
    const date = new Date('2025-01-31T14:30:00.000Z');
    expect($DateLike.parse(date)).toEqual(date);
  });

  it('should convert an ISO 8601 date-time in UTC to a Date', () => {
    expect($DateLike.parse('2025-01-31T14:30:00.000Z')).toEqual(new Date('2025-01-31T14:30:00.000Z'));
  });

  it('should convert an ISO 8601 date-time with an offset to the instant it denotes', () => {
    expect($DateLike.parse('2025-01-31T14:30:00+05:30')).toEqual(new Date('2025-01-31T09:00:00.000Z'));
  });

  it.each([
    ['an empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['a number', 1_738_333_800_000],
    ['a boolean', true],
    ['an object', {}],
    ['a date without a time', '2025-01-31'],
    ['a date-time without an offset, whose instant depends on the reader\u2019s time zone', '2025-01-31T14:30:00'],
    ['a malformed string', 'yesterday'],
    ['a date-time that does not exist', '2025-02-30T14:30:00Z'],
    ['an invalid Date', new Date(Number.NaN)]
  ])('should reject %s, rather than read it as some other moment', (_, value) => {
    expect($DateLike.safeParse(value).success).toBe(false);
  });
});

describe('$TimeZone', () => {
  it.each([
    ...['America/Toronto', 'America/Argentina/Buenos_Aires', 'America/Port-au-Prince', 'Etc/GMT+5'],
    ...['Asia/Kolkata', 'Asia/Calcutta', 'US/Eastern', 'UTC', 'GMT', 'Etc/UTC']
  ])('should accept %s, whether it is the current name or an older one a browser still reports', (name) => {
    expect($TimeZone.parse(name)).toBe(name);
  });

  it.each([
    ['CST6CDT', 'America/Chicago'],
    ['EST5EDT', 'America/New_York'],
    ['MST7MDT', 'America/Denver'],
    ['PST8PDT', 'America/Los_Angeles']
  ])('should read %s, which Chromium can report, as %s, since not every browser knows the first name', (name, city) => {
    expect($TimeZone.parse(name)).toBe(city);
  });

  it('should accept every zone this runtime can list', () => {
    expect(Intl.supportedValuesOf('timeZone').filter((name) => !$TimeZone.safeParse(name).success)).toEqual([]);
  });

  it('should accept a location it does not know, since a browser can have a newer list of zones than the server', () => {
    expect($TimeZone.safeParse('America/Not_Created_Yet').success).toBe(true);
  });

  it('should describe itself in the API reference with a pattern that a real name matches', () => {
    // JSON Schema has no place for the flags of a regular expression.
    const { pattern } = z.toJSONSchema($TimeZone, { io: 'input' });
    expect('America/Toronto').toMatch(new RegExp(String(pattern)));
  });

  it.each(['', 'Mars/Olympus', 'Etc/Unknown', '-05:00', '+00:00', 'America/'])(
    'should reject %j, which names no zone',
    (name) => {
      expect($TimeZone.safeParse(name).success).toBe(false);
    }
  );

  it.each(['BST', 'IST', 'CST', 'SystemV/EST5'])(
    'should reject %s, which some runtimes read as another place and others refuse',
    (name) => {
      expect($TimeZone.safeParse(name).success).toBe(false);
    }
  );
});

describe('resolveTimeZone', () => {
  it('should keep a time zone this runtime knows', () => {
    expect(resolveTimeZone('America/Toronto')).toBe('America/Toronto');
  });

  it.each([null, undefined, 'America/Not_Created_Yet'])(
    'should read %s as UTC, so a date can still be shown',
    (name) => {
      expect(resolveTimeZone(name)).toBe('UTC');
    }
  );
});

describe('$CollectionDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['a past date', '2024-01-15T00:00:00.000Z'],
    ['the current moment', '2026-06-22T10:01:00.000Z']
  ])('should accept %s', (_, date) => {
    vi.setSystemTime('2026-06-22T10:01:00.000Z');
    expect($CollectionDate.parse(date)).toEqual(new Date(date));
  });

  it("should accept today's date just after midnight in the easternmost time zone, where it is still yesterday in UTC", () => {
    vi.setSystemTime('2026-06-22T00:01:00.000+14:00');
    expect($CollectionDate.safeParse('2026-06-22T00:00:00.000Z').success).toBe(true);
  });

  it('should reject a date more than a day ahead, read against the clock at each parse', () => {
    vi.setSystemTime('2026-06-22T10:00:00.000Z');
    expect($CollectionDate.safeParse('2026-06-23T10:00:00.001Z').success).toBe(false);
    vi.setSystemTime('2026-06-22T10:00:00.001Z');
    expect($CollectionDate.safeParse('2026-06-23T10:00:00.001Z').success).toBe(true);
  });
});

describe('$GroupScopableSubjectName', () => {
  it.each(['all', 'Instrument'])(
    'should reject %s, which has no single group field to confine a grant to',
    (subject) => {
      expect($GroupScopableSubjectName.safeParse(subject).success).toBe(false);
    }
  );

  it.each(['Assignment', 'Group', 'InstrumentRecord', 'InstrumentRepo', 'Session', 'Subject', 'User'])(
    'should accept %s',
    (subject) => {
      expect($GroupScopableSubjectName.safeParse(subject).success).toBe(true);
    }
  );
});

describe('$UserPermission', () => {
  it('should accept a grant confined to a group on a resource that has one', () => {
    expect($UserPermission.safeParse({ action: 'read', groupId: 'group-1', subject: 'Subject' }).success).toBe(true);
  });

  it('should accept an unscoped grant on every resource', () => {
    expect($UserPermission.safeParse({ action: 'manage', groupId: null, subject: 'all' }).success).toBe(true);
  });

  it.each(['all', 'Instrument'])('should reject a grant confined to a group on %s', (subject) => {
    const result = $UserPermission.safeParse({ action: 'read', groupId: 'group-1', subject });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['groupId']);
  });

  it('should reject an omitted scope, so a forgotten group is never read as every group', () => {
    expect($UserPermission.safeParse({ action: 'read', subject: 'Subject' }).success).toBe(false);
  });
});

describe('isGrantablePermission', () => {
  it.each(['create', 'delete', 'manage', 'update'] as const)(
    'should refuse %s User, since every route that writes a user is admin-only',
    (action) => {
      expect(isGrantablePermission({ action, subject: 'User' })).toBe(false);
    }
  );

  it('should allow read User, which scopes the user list a grantee sees', () => {
    expect(isGrantablePermission({ action: 'read', subject: 'User' })).toBe(true);
  });

  it('should allow a write on any other resource', () => {
    expect(isGrantablePermission({ action: 'update', subject: 'Subject' })).toBe(true);
  });
});

describe('$Json', () => {
  it('should accept a value nesting arrays and records of JSON literals', () => {
    expect($Json.safeParse({ a: [1, 'two', true, null, { b: false }] }).success).toBe(true);
  });
  it('should reject a value containing a function', () => {
    expect($Json.safeParse({ a: () => null }).success).toBe(false);
  });
});

describe('resolveActiveLanguage', () => {
  it('should keep a reader on their language while the instance still offers it', () => {
    expect(resolveActiveLanguage('fr', ['en', 'fr'])).toBe('fr');
  });

  it('should move a reader off a deactivated language, which the toggle no longer offers a way out of', () => {
    expect(resolveActiveLanguage('es', ['en', 'fr'])).toBe('en');
  });

  it('should fall back to the first offered language, so the result does not depend on click order', () => {
    expect(resolveActiveLanguage('en', ['fr', 'es'])).toBe('fr');
  });
});

describe('$LicenseIdentifier', () => {
  it('should accept a recognized SPDX identifier', () => {
    expect($LicenseIdentifier.safeParse('MIT').success).toBe(true);
  });
  it('should reject a string not in the license map', () => {
    expect($LicenseIdentifier.safeParse('NOT-A-LICENSE').success).toBe(false);
  });
});

describe('$RegexString', () => {
  it('should accept a string that compiles as a regular expression', () => {
    expect($RegexString.safeParse('^[a-z]+$').success).toBe(true);
  });
  it('should reject a string that is not a valid regular expression', () => {
    expect($RegexString.safeParse('(unterminated').success).toBe(false);
  });
});

describe('toInstrumentAuthoringLanguage', () => {
  it('should pass through an interface language that instruments may be authored in', () => {
    expect(toInstrumentAuthoringLanguage('fr')).toBe('fr');
  });
  it('should fall back to English for an interface language instruments cannot be authored in', () => {
    expect(toInstrumentAuthoringLanguage('es')).toBe('en');
  });
});

describe('$ObjectId', () => {
  it.each(['507f1f77bcf86cd799439011', '507F1F77BCF86CD799439011', '000000000000000000000000'])(
    'should accept the ObjectID %s',
    (id) => {
      expect($ObjectId.parse(id)).toBe(id);
    }
  );

  it.each([
    ['an empty string', ''],
    ['a word', 'abc'],
    ['23 characters', '507f1f77bcf86cd79943901'],
    ['25 characters', '507f1f77bcf86cd7994390111'],
    ['24 characters that are not all hexadecimal', '507f1f77bcf86cd79943901g'],
    ['a valid ObjectID with a trailing newline', '507f1f77bcf86cd799439011\n'],
    ['undefined', undefined],
    ['a number', 507_000_000_000],
    ['null', null]
  ])('should reject %s', (_, value) => {
    expect($ObjectId.safeParse(value).success).toBe(false);
  });
});
