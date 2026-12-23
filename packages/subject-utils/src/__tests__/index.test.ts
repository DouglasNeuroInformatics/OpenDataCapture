import type { ClinicalSubjectIdentificationData } from '@opendatacapture/schemas/subject';
import { describe, expect, it } from 'vitest';

import {
  deriveCustomFieldsSubjectId,
  encodeScopedSubjectId,
  formatSubjectFullName,
  generateSubjectHash,
  inferSubjectIdentificationMethod,
  isSubjectWithPersonalInfo,
  normalizeCustomFieldValue,
  removeSubjectIdScope,
  toStoredSubjectId
} from '../index.js';

const validIdentificationData = {
  dateOfBirth: new Date('1990-01-01'),
  firstName: 'Jane',
  lastName: 'Doe',
  sex: 'FEMALE'
} as const;

const nameHash = '520be817915752b50f418a743a54b692ce8e2a0a3421931598ffad246182568f';

const customFieldsSubjectId = 'cf_1284ad542e92c54dbe37f0dc1f37114bb4ca53d7000a810e7c30359f15d7ec34';

describe('generateSubjectHash', () => {
  it('should hash valid clinical identification data to a deterministic string', async () => {
    await expect(generateSubjectHash(validIdentificationData)).resolves.toEqual(
      await generateSubjectHash(validIdentificationData)
    );
  });
  it('should hash accented names the same as their unaccented transliteration', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, firstName: 'Jané' })).resolves.toEqual(
      await generateSubjectHash({ ...validIdentificationData, firstName: 'Jane' })
    );
  });
  it('should hash different identification data to different strings', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, lastName: 'Smith' })).resolves.not.toEqual(
      await generateSubjectHash(validIdentificationData)
    );
  });
  it('should reject a missing dateOfBirth', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, dateOfBirth: 'not-a-date' as any })).rejects.toThrow(
      /dateOfBirth/
    );
  });
  it('should reject a missing firstName', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, firstName: undefined as any })).rejects.toThrow(
      /firstName/
    );
  });
  it('should reject a missing lastName', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, lastName: undefined as any })).rejects.toThrow(
      /lastName/
    );
  });
  it('should reject a sex that is neither MALE nor FEMALE', async () => {
    await expect(generateSubjectHash({ ...validIdentificationData, sex: 'OTHER' as any })).rejects.toThrow(/sex/);
  });

  describe('known outputs, which are the stored ids of existing subjects', () => {
    const digestOf = (data: Partial<ClinicalSubjectIdentificationData>) => {
      return generateSubjectHash({ ...validIdentificationData, ...data });
    };

    it('should hash Jane Doe, born 1990-01-01, female, as JANEDOE19900101FEMALE', async () => {
      await expect(digestOf({})).resolves.toBe('520be817915752b50f418a743a54b692ce8e2a0a3421931598ffad246182568f');
    });
    it('should hash the sex, so a male Jane Doe is another subject', async () => {
      await expect(digestOf({ sex: 'MALE' })).resolves.toBe(
        'a4c3acc853e01af7d008cef43cd706e7172546adab038253227cb508f914dff2'
      );
    });
    it('should hash the UTC date of birth, so 23:00 at UTC-5 counts as the next day', async () => {
      await expect(digestOf({ dateOfBirth: new Date('1990-01-01T23:00:00.000-05:00') })).resolves.toBe(
        '69a9b6a4c7f6ea5aa909bf49de9b3255f545ee73198f35c73591b92597e5a9e2'
      );
    });
    it('should ignore accents, so Jané is the same subject as Jane', async () => {
      await expect(digestOf({ firstName: 'Jané' })).resolves.toBe(
        '520be817915752b50f418a743a54b692ce8e2a0a3421931598ffad246182568f'
      );
    });
    it('should spell out a ligature, so Lebœuf hashes as LEBOEUF', async () => {
      await expect(digestOf({ lastName: 'Lebœuf' })).resolves.toBe(
        'b6b01685562db0f6a70e2f733d5bb69a324606a3a2b453bdd2cd188366ab3ff7'
      );
    });
    it('should hash Leboeuf as LEBOEUF, so it is the same subject as Lebœuf', async () => {
      await expect(digestOf({ lastName: 'Leboeuf' })).resolves.toBe(
        'b6b01685562db0f6a70e2f733d5bb69a324606a3a2b453bdd2cd188366ab3ff7'
      );
    });
    it('should remove a plain hyphen, so Jean-Paul hashes as JEANPAUL', async () => {
      await expect(digestOf({ firstName: 'Jean-Paul' })).resolves.toBe(
        '8665e6f202aacdd33ed13e7ee8b009c0a8ca251b38538cb4b67726bd32e74a22'
      );
    });
    it('should keep a space, so Jean Paul hashes as JEAN PAUL', async () => {
      await expect(digestOf({ firstName: 'Jean Paul' })).resolves.toBe(
        '121a8f52d912a1a528a2e9ab64161565b30e49b2a8e2d4854f8eb7724fd6c2fa'
      );
    });
    it('should keep a non-breaking hyphen as a plain one, so Jean\u2011Paul hashes as JEAN-PAUL', async () => {
      await expect(digestOf({ firstName: 'Jean\u2011Paul' })).resolves.toBe(
        '3e5e80408aff02aabe1801569cb21e2aadb8d28db7914f392df0ce16fc698dba'
      );
    });
    it('should keep a trailing space, so Jean-Paul followed by a space hashes as JEANPAUL with the space', async () => {
      await expect(digestOf({ firstName: 'Jean-Paul ' })).resolves.toBe(
        'f0d8a30dafa14c148c715b6254ba6a9756d3a475e4d18491be6f2e6a2cdfd99f'
      );
    });
    it("should keep an apostrophe, so O'Brien hashes as O'BRIEN", async () => {
      await expect(digestOf({ lastName: "O'Brien" })).resolves.toBe(
        '93cf2857f689f1868ddd4792bcb19fab10ff46027fa453f27c249578f8739e0e'
      );
    });
    it('should romanize 李 as Li followed by a space', async () => {
      await expect(digestOf({ firstName: '李' })).resolves.toBe(
        '0062948bce4a918ea435a2412dd14aa3e5a7b64980a390155946d6f7104752f3'
      );
    });
    it('should romanize 里 as Li too, so it is the same subject as 李', async () => {
      await expect(digestOf({ firstName: '里' })).resolves.toBe(
        '0062948bce4a918ea435a2412dd14aa3e5a7b64980a390155946d6f7104752f3'
      );
    });
  });
});

describe('isSubjectWithPersonalInfo', () => {
  it('should return true when every personal info field is present', () => {
    expect(
      isSubjectWithPersonalInfo({
        dateOfBirth: new Date('1990-01-01'),
        firstName: 'Jane',
        id: 'subject-1',
        lastName: 'Doe',
        sex: 'FEMALE'
      })
    ).toBe(true);
  });
  it('should return true for a subject identified by name whose name is not saved', () => {
    expect(
      isSubjectWithPersonalInfo({
        dateOfBirth: new Date('1990-01-01'),
        firstName: null,
        id: nameHash,
        lastName: null,
        sex: 'FEMALE'
      })
    ).toBe(true);
  });
  it('should return false when the date of birth is null', () => {
    expect(
      isSubjectWithPersonalInfo({
        dateOfBirth: null,
        firstName: 'Jane',
        id: 'subject-1',
        lastName: 'Doe',
        sex: 'FEMALE'
      })
    ).toBe(false);
  });
  it('should return false when the sex is unknown', () => {
    expect(isSubjectWithPersonalInfo({ dateOfBirth: new Date('1990-01-01'), id: nameHash })).toBe(false);
  });
  it('should return false for a custom id without a full name, whose date of birth and sex are optional details', () => {
    expect(
      isSubjectWithPersonalInfo({
        dateOfBirth: new Date('1990-01-01'),
        firstName: undefined,
        id: 'subject-1',
        lastName: 'Doe',
        sex: 'FEMALE'
      })
    ).toBe(false);
  });
});

describe('formatSubjectFullName', () => {
  it('should join the first and last name', () => {
    expect(formatSubjectFullName({ firstName: 'Jane', lastName: 'Doe' })).toBe('Jane Doe');
  });
  it('should return null when either name is not known, as when the instance saves none', () => {
    expect(formatSubjectFullName({ firstName: null, lastName: null })).toBeNull();
    expect(formatSubjectFullName({ firstName: 'Jane' })).toBeNull();
  });
});

describe('encodeScopedSubjectId', () => {
  it('should join the group name and subject ID with a $, replacing spaces with underscores', () => {
    expect(encodeScopedSubjectId('123', { groupName: 'My Group' })).toBe('My_Group$123');
  });
});

describe('removeSubjectIdScope', () => {
  it('should re-export the runtime-internal implementation', () => {
    expect(removeSubjectIdScope('My_Group$123')).toBe('123');
  });
});

describe('inferSubjectIdentificationMethod', () => {
  it('should read a bare 64-character lowercase hex digest as a name hash', () => {
    expect(inferSubjectIdentificationMethod(nameHash)).toBe('PERSONAL_INFO');
  });
  it('should read an uppercase digest as a custom id, since a name hash is always lowercase', () => {
    expect(inferSubjectIdentificationMethod(nameHash.toUpperCase())).toBe('CUSTOM_ID');
  });
  it('should read a truncated digest as a custom id', () => {
    expect(inferSubjectIdentificationMethod(nameHash.slice(0, 63))).toBe('CUSTOM_ID');
  });
  it('should read a scoped digest as a custom id, since a name hash is never scoped', () => {
    expect(inferSubjectIdentificationMethod(`My_Group$${nameHash}`)).toBe('CUSTOM_ID');
  });
  it('should read any other value as a custom id', () => {
    expect(inferSubjectIdentificationMethod('ex_111')).toBe('CUSTOM_ID');
  });
  it('should read cf_ followed by 64 lowercase hex characters as derived from custom fields', () => {
    expect(inferSubjectIdentificationMethod(customFieldsSubjectId)).toBe('CUSTOM_FIELDS');
  });
  it('should read cf_ followed by uppercase hex as a custom id, since derivation never writes it', () => {
    expect(inferSubjectIdentificationMethod(`cf_${nameHash.toUpperCase()}`)).toBe('CUSTOM_ID');
  });
  it('should read cf_ followed by a digest of the wrong length as a custom id', () => {
    expect(inferSubjectIdentificationMethod(customFieldsSubjectId.slice(0, -1))).toBe('CUSTOM_ID');
  });
});

describe('toStoredSubjectId', () => {
  it('should scope a custom id to the group, as Start Session stores it', () => {
    expect(toStoredSubjectId('ex_111', { groupName: 'My Group' })).toBe('My_Group$ex_111');
  });
  it('should leave a name hash unscoped, so it names the subject every group shares', () => {
    expect(toStoredSubjectId(nameHash, { groupName: 'My Group' })).toBe(nameHash);
  });
  it('should scope an uppercase digest, which cannot be a name hash', () => {
    expect(toStoredSubjectId(nameHash.toUpperCase(), { groupName: 'My Group' })).toBe(
      `My_Group$${nameHash.toUpperCase()}`
    );
  });
  it('should leave a value that already holds a scope alone', () => {
    expect(toStoredSubjectId('Other_Group$ex_111', { groupName: 'My Group' })).toBe('Other_Group$ex_111');
  });
  it('should leave a custom-fields id unscoped, so it names the subject every group shares', () => {
    expect(toStoredSubjectId(customFieldsSubjectId, { groupName: 'My Group' })).toBe(customFieldsSubjectId);
  });
});

describe('normalizeCustomFieldValue', () => {
  it.each([
    ['Jané', 'JANE'],
    ['Jean Paul', 'JEANPAUL'],
    ['Jean\u2011Paul', 'JEANPAUL'],
    ["O'Brien", 'OBRIEN'],
    ['ab-12 34', 'AB1234'],
    ['１２３４', '1234'],
    ['Straße', 'STRASSE'],
    ['Иван', 'ИВАН']
  ])('should keep only the uppercase letters and digits of %s, giving %s', (typed, normalized) => {
    expect(normalizeCustomFieldValue(typed)).toBe(normalized);
  });
  it.each([
    ['Lebœuf', 'LEBOEUF'],
    ['Ægir', 'AEGIR'],
    ['Sørensen', 'SORENSEN'],
    ['Łukasz', 'LUKASZ'],
    ['Đorđe', 'DORDE'],
    ['Ðóra', 'DORA'],
    ['Þór', 'THOR']
  ])('should spell out the letters NFKD leaves whole, so %s becomes %s', (typed, normalized) => {
    expect(normalizeCustomFieldValue(typed)).toBe(normalized);
  });
  it('should keep 李 and 里 apart, so two subjects are never merged', () => {
    expect([normalizeCustomFieldValue('李'), normalizeCustomFieldValue('里')]).toEqual(['李', '里']);
  });
  it.each([
    ['किरण', 'करण'],
    ['สวัสดี', 'สวสด'],
    ['が', 'か'],
    ['Йван', 'Иван']
  ])('should keep the marks a non-Latin script spells with, so %s and %s are never merged', (marked, unmarked) => {
    expect(normalizeCustomFieldValue(marked)).not.toBe(normalizeCustomFieldValue(unmarked));
  });
  it('should remove a combining mark that uppercasing introduces, so ǰ becomes J', () => {
    expect(normalizeCustomFieldValue('ǰ')).toBe('J');
  });
  it('should normalize punctuation alone to an empty string', () => {
    expect(normalizeCustomFieldValue(' -/. ')).toBe('');
  });
});

describe('deriveCustomFieldsSubjectId', () => {
  const salt = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';

  it('should derive with PBKDF2-SHA-256 over the JSON array of normalized values at 600,000 iterations', async () => {
    await expect(deriveCustomFieldsSubjectId(['AB12', 'REX'], { iterations: 600_000, salt })).resolves.toBe(
      'cf_1284ad542e92c54dbe37f0dc1f37114bb4ca53d7000a810e7c30359f15d7ec34'
    );
  });
  it('should use the iteration count it is given', async () => {
    await expect(deriveCustomFieldsSubjectId(['AB12', 'REX'], { iterations: 1000, salt })).resolves.toBe(
      'cf_55bf9f2b20c484237eb7ff3a865164f9436c155b4ed7051db5282c45224959af'
    );
  });
  it('should normalize each value itself, so a caller cannot forget to', async () => {
    await expect(deriveCustomFieldsSubjectId(['ab-12', ' Rex '], { iterations: 1000, salt })).resolves.toBe(
      'cf_55bf9f2b20c484237eb7ff3a865164f9436c155b4ed7051db5282c45224959af'
    );
  });
  it('should keep field boundaries, so ["AB", "C"] and ["A", "BC"] are different subjects', async () => {
    await expect(
      Promise.all([
        deriveCustomFieldsSubjectId(['AB', 'C'], { iterations: 1000, salt }),
        deriveCustomFieldsSubjectId(['A', 'BC'], { iterations: 1000, salt })
      ])
    ).resolves.toEqual([
      'cf_b259140eea61c11ee9ae9e9c588c8658cd07b34becd5384d522434beb51df58b',
      'cf_7c273fcc2043db276f976eca3f6d342152d8f86ad75e58e8d6d6a801f02c4504'
    ]);
  });
  it('should hash the UTF-8 encoding, so 李 and 里 give different ids', async () => {
    await expect(
      Promise.all([
        deriveCustomFieldsSubjectId(['李'], { iterations: 1000, salt }),
        deriveCustomFieldsSubjectId(['里'], { iterations: 1000, salt })
      ])
    ).resolves.toEqual([
      'cf_b8371d43ffc6f1407359605879b8705cda6689915f39b7499fc92a0d5f3c4b22',
      'cf_ee997483bb6ef14ebb034cb15635cf14b8f5a7a5a0487ea6ccd971fc3d281f8f'
    ]);
  });
  it('should derive an id read back as derived from custom fields', async () => {
    const id = await deriveCustomFieldsSubjectId(['AB12'], { iterations: 1, salt });
    expect(inferSubjectIdentificationMethod(id)).toBe('CUSTOM_FIELDS');
  });
  it('should refuse a value that normalizes to nothing, rather than hash an empty field', async () => {
    await expect(deriveCustomFieldsSubjectId(['AB12', '--'], { iterations: 1000, salt })).rejects.toThrow(
      /letter or digit/
    );
  });
  it('should refuse an empty list of values, which would give every subject the same id', async () => {
    await expect(deriveCustomFieldsSubjectId([], { iterations: 1000, salt })).rejects.toThrow(/at least one value/);
  });
  it('should refuse a salt that is not 64 lowercase hex characters, rather than derive from misread bytes', async () => {
    await expect(deriveCustomFieldsSubjectId(['AB12'], { iterations: 1000, salt: salt.toUpperCase() })).rejects.toThrow(
      /salt/
    );
  });
});
