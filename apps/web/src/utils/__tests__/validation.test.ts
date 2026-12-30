import type { TranslateFunction, TranslationKey } from '@douglasneuroinformatics/libui/i18n';
import { MAX_PASSWORD_LENGTH, MIN_PHONE_DIGITS } from '@opendatacapture/schemas/user';
import { describe, expect, it } from 'vitest';
import { z } from 'zod/v4';

import {
  $Email,
  $OptionalPassword,
  $PhoneNumber,
  $RedirectUrl,
  clearedIfBlank,
  findRedirectUrlError,
  omittedIfBlank,
  omittedIfUnchanged,
  requiresGroup,
  validationSummary
} from '../validation';

const t: TranslateFunction<TranslationKey> = (arg) => (typeof arg === 'string' ? arg : (arg.en ?? ''));

const parseWith = (schema: z.ZodType<string>) => {
  return (value: string) => {
    const result = schema.safeParse(value);
    return { issues: result.error?.issues ?? [], success: result.success };
  };
};

const parseEmail = parseWith($Email(t));
const parsePhoneNumber = parseWith($PhoneNumber(t));

describe('clearedIfBlank', () => {
  it('should map a blank value to null, so an update clears the field', () => {
    expect(clearedIfBlank('')).toBeNull();
  });

  it('should leave a filled value untouched', () => {
    expect(clearedIfBlank('jane.doe@example.org')).toBe('jane.doe@example.org');
  });
});

describe('omittedIfBlank', () => {
  it('should map a blank value to undefined, since a create has nothing to clear', () => {
    expect(omittedIfBlank('')).toBeUndefined();
  });

  it('should leave a filled value untouched', () => {
    expect(omittedIfBlank('jane.doe@example.org')).toBe('jane.doe@example.org');
  });
});

describe('omittedIfUnchanged', () => {
  it('should omit a value the user never touched, so the write schema never sees it', () => {
    expect(omittedIfUnchanged('123', '123')).toBeUndefined();
  });

  it('should treat a blank field over an absent value as unchanged', () => {
    expect(omittedIfUnchanged('', null)).toBeUndefined();
  });

  it('should treat a missing field over an absent value as unchanged', () => {
    expect(omittedIfUnchanged(undefined, undefined)).toBeUndefined();
  });

  it('should clear a value the user blanked out', () => {
    expect(omittedIfUnchanged('', '5145551234')).toBeNull();
  });

  it('should send an edited value', () => {
    expect(omittedIfUnchanged('5145551234', '123')).toBe('5145551234');
  });
});

describe('$OptionalPassword', () => {
  it('should read a blank field as no password at all, so clearing one does not reject it', () => {
    expect($OptionalPassword.parse('')).toBeUndefined();
  });

  it('should read an untouched field as no password at all', () => {
    expect($OptionalPassword.parse(undefined)).toBeUndefined();
  });

  it('should leave a password the user typed untouched', () => {
    expect($OptionalPassword.parse('pilot-cargo-vivid-mural-badge')).toBe('pilot-cargo-vivid-mural-badge');
  });

  it('should accept a password of the longest length an account can be given', () => {
    expect($OptionalPassword.safeParse('a'.repeat(MAX_PASSWORD_LENGTH)).success).toBe(true);
  });

  it('should reject a longer password, so the form says why before the API refuses it without a reason to show', () => {
    expect($OptionalPassword.safeParse('a'.repeat(MAX_PASSWORD_LENGTH + 1)).success).toBe(false);
  });
});

describe('$PhoneNumber', () => {
  it('should accept a blank value', () => {
    expect(parsePhoneNumber('').success).toBe(true);
  });

  it('should accept a standard North American number', () => {
    expect(parsePhoneNumber('+15145551234').success).toBe(true);
  });

  it('should accept a number with spaces, dashes, and parentheses', () => {
    expect(parsePhoneNumber('(514) 555-1234').success).toBe(true);
  });

  it('should accept a number with exactly the minimum number of digits', () => {
    expect(parsePhoneNumber('12-34-567').success).toBe(true);
  });

  it('should reject a well-formed number with too few digits', () => {
    const { issues } = parsePhoneNumber('12-34-56');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toBe(`Phone number must contain at least ${MIN_PHONE_DIGITS} digits`);
  });

  it('should reject a malformed number with a format message', () => {
    const { issues } = parsePhoneNumber('abcdefgh');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toBe('Invalid phone number');
  });

  it('should accept the number already on the record, even one predating the digit minimum', () => {
    expect(parseWith($PhoneNumber(t, '123'))('123').success).toBe(true);
  });

  it('should still reject a short number that is not the one on record', () => {
    expect(parseWith($PhoneNumber(t, '123'))('456').success).toBe(false);
  });
});

describe('$Email', () => {
  it('should accept a blank value', () => {
    expect(parseEmail('').success).toBe(true);
  });

  it('should accept a well-formed address', () => {
    expect(parseEmail('jane.doe@example.org').success).toBe(true);
  });

  it('should reject a malformed address with a translated message', () => {
    const { issues } = parseEmail('jane.doe@');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toBe('Invalid email address');
  });
});

describe('findRedirectUrlError', () => {
  it('should find nothing wrong with an https URL', () => {
    expect(findRedirectUrlError('https://example.com/done')).toBeNull();
  });

  it('should explain that a redirect URL must be https', () => {
    expect(findRedirectUrlError('http://example.com/done')).toContain('https://');
  });
});

describe('$RedirectUrl', () => {
  it('should accept a blank field, since an assignment need not redirect', () => {
    expect($RedirectUrl.safeParse('').success).toBe(true);
  });

  it('should reject a filled field that is not an https URL', () => {
    expect($RedirectUrl.safeParse('javascript:alert(1)').success).toBe(false);
  });
});

describe('requiresGroup', () => {
  it('should not require a group for an admin, who is never scoped to one', () => {
    expect(requiresGroup({ basePermissionLevel: 'ADMIN' })).toBe(false);
  });

  it.each(['GROUP_MANAGER', 'STANDARD'] as const)('should require a group for a %s user', (basePermissionLevel) => {
    expect(requiresGroup({ basePermissionLevel })).toBe(true);
  });

  it('should require a group when the permission level is null, since that is not an admin', () => {
    expect(requiresGroup({ basePermissionLevel: null })).toBe(true);
  });

  it('should not require a group for a disabled account, which exists only to attribute uploaded data', () => {
    expect(requiresGroup({ basePermissionLevel: 'STANDARD', disabled: true })).toBe(false);
  });

  it('should still require a group for a non-admin explicitly marked as enabled', () => {
    expect(requiresGroup({ basePermissionLevel: 'STANDARD', disabled: false })).toBe(true);
  });
});

describe('validationSummary', () => {
  const errorWith = (...messages: string[]) => ({
    issues: messages.map((message) => ({ code: 'custom', message, path: [] })),
    name: 'ZodError'
  });

  it('should state every distinct reason the submit was rejected', () => {
    expect(validationSummary(errorWith('Invalid email address', 'Passwords must match'))).toBe(
      'Invalid email address Passwords must match'
    );
  });

  it('should say a repeated reason once, since several blank fields raise one shared message', () => {
    expect(validationSummary(errorWith('This field is required', 'This field is required'))).toBe(
      'This field is required'
    );
  });
});
