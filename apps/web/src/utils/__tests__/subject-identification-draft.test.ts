import type { SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import { describe, expect, it } from 'vitest';

import {
  createCustomFieldDraft,
  createCustomFieldsDraft,
  findCustomFieldIssues,
  isCustomFieldsLabelMissing,
  toSubjectIdentificationDraft,
  toUpdateSubjectIdentificationSettingsData
} from '../subject-identification-draft';

import type { CustomFieldDraft, SubjectIdentificationDraft } from '../subject-identification-draft';

const settings: SubjectIdentificationSettings = {
  customFields: {
    fields: [
      { label: { en: 'Animal ID' }, pattern: '[0-9]+' },
      { description: { fr: 'Numéro de la cage' }, label: { en: 'Cage' }, pattern: '[A-Z]+' }
    ],
    iterations: 600_000,
    label: { en: 'Animal information' },
    salt: 'ab'.repeat(32)
  },
  isCustomFieldsLocked: false,
  isNameSavingEnabled: false,
  offeredMethods: ['CUSTOM_ID', 'CUSTOM_FIELDS']
};

const field = (overrides: Partial<CustomFieldDraft> = {}): CustomFieldDraft => ({
  key: 'field',
  label: { en: 'Animal ID' },
  pattern: '[0-9]+',
  ...overrides
});

describe('createCustomFieldDraft', () => {
  it('should give each new field its own key, so two new fields keep their own inputs when reordered', () => {
    expect(createCustomFieldDraft().key).not.toBe(createCustomFieldDraft().key);
  });
});

describe('createCustomFieldsDraft', () => {
  it('should start a definition with one blank field, since a definition has at least one', () => {
    expect(createCustomFieldsDraft()).toMatchObject({ fields: [{ label: {}, pattern: '' }], label: {} });
  });
});

describe('toSubjectIdentificationDraft', () => {
  it('should keep the stored fields in order, each with its own key', () => {
    const draft = toSubjectIdentificationDraft(settings);
    expect(draft.customFields?.fields.map(({ label }) => label.en)).toStrictEqual(['Animal ID', 'Cage']);
    expect(new Set(draft.customFields?.fields.map(({ key }) => key)).size).toBe(2);
  });

  it('should leave out the salt and iteration count, which only the server sets', () => {
    expect(toSubjectIdentificationDraft(settings).customFields).not.toHaveProperty('salt');
  });

  it('should hold no definition when none is stored', () => {
    expect(
      toSubjectIdentificationDraft({
        customFields: null,
        isCustomFieldsLocked: false,
        isNameSavingEnabled: false,
        offeredMethods: ['CUSTOM_ID']
      })
    ).toMatchObject({ customFields: null });
  });

  it.each([true, false])(
    'should hold no choice about saving names (stored as %s) until the administrator makes one',
    (isNameSavingEnabled) => {
      const draft = toSubjectIdentificationDraft({ ...settings, isNameSavingEnabled });
      expect(draft.isNameSavingEnabled).toBeUndefined();
    }
  );

  it('should hold whether the fields were locked when read, so a reorder made before a lock can be refused', () => {
    expect(toSubjectIdentificationDraft({ ...settings, isCustomFieldsLocked: true }).expectedIsCustomFieldsLocked).toBe(
      true
    );
  });

  it('should hold the offered methods', () => {
    expect(toSubjectIdentificationDraft(settings).offeredMethods).toStrictEqual(['CUSTOM_ID', 'CUSTOM_FIELDS']);
  });
});

describe('toUpdateSubjectIdentificationSettingsData', () => {
  const draft: SubjectIdentificationDraft = {
    customFields: null,
    expectedIsCustomFieldsLocked: false,
    isNameSavingEnabled: undefined,
    offeredMethods: ['CUSTOM_ID']
  };

  it.each([true, false])(
    'should leave out whether names are saved (stored as %s) while the administrator has not chosen',
    (isNameSavingEnabled) => {
      const data = toUpdateSubjectIdentificationSettingsData(draft, { isNameSavingEnabled });
      expect(data).not.toHaveProperty('isNameSavingEnabled');
    }
  );

  it('should send whether names are saved once the administrator has chosen otherwise', () => {
    const data = toUpdateSubjectIdentificationSettingsData(
      { ...draft, isNameSavingEnabled: false },
      { isNameSavingEnabled: true }
    );
    expect(data.isNameSavingEnabled).toBe(false);
  });

  it('should leave out a choice that is already stored, which would ask to confirm a deletion for nothing', () => {
    const data = toUpdateSubjectIdentificationSettingsData(
      { ...draft, isNameSavingEnabled: false },
      { isNameSavingEnabled: false }
    );
    expect(data).not.toHaveProperty('isNameSavingEnabled');
  });

  it('should send the fields without their keys and with blank languages left out', () => {
    const data = toUpdateSubjectIdentificationSettingsData(
      {
        ...draft,
        customFields: { fields: [field({ label: { en: 'Animal ID', fr: ' ' } })], label: { en: 'Animal', es: '' } }
      },
      settings
    );
    expect(data).toStrictEqual({
      customFields: {
        fields: [{ description: null, label: { en: 'Animal ID' }, pattern: '[0-9]+', patternErrorMessage: null }],
        label: { en: 'Animal' }
      },
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID']
    });
  });

  it('should send optional text written in any language', () => {
    const data = toUpdateSubjectIdentificationSettingsData(
      {
        ...draft,
        customFields: {
          fields: [field({ description: { fr: 'Aide' }, patternErrorMessage: { es: 'Error' } })],
          label: {}
        }
      },
      settings
    );
    expect(data.customFields?.fields[0]).toMatchObject({
      description: { fr: 'Aide' },
      patternErrorMessage: { es: 'Error' }
    });
  });

  it('should send a removed definition as null', () => {
    expect(toUpdateSubjectIdentificationSettingsData(draft, settings)).toStrictEqual({
      customFields: null,
      expectedIsCustomFieldsLocked: false,
      offeredMethods: ['CUSTOM_ID']
    });
  });
});

describe('findCustomFieldIssues', () => {
  it('should find nothing wrong with a labelled field whose pattern compiles', () => {
    expect(findCustomFieldIssues(field())).toStrictEqual({ label: false, pattern: false });
  });

  it('should flag a label with no content in any language', () => {
    expect(findCustomFieldIssues(field({ label: { en: ' ', fr: '' } })).label).toBe(true);
  });

  it('should flag a missing pattern', () => {
    expect(findCustomFieldIssues(field({ pattern: '' })).pattern).toBe(true);
  });

  it('should flag a pattern that does not compile with the u flag, as the forms compile it', () => {
    expect(findCustomFieldIssues(field({ pattern: '\\-' })).pattern).toBe(true);
  });
});

describe('isCustomFieldsLabelMissing', () => {
  it('should flag a method label with no content in any language', () => {
    expect(isCustomFieldsLabelMissing({ fields: [field()], label: { en: '' } })).toBe(true);
  });

  it('should accept a method label written in one language', () => {
    expect(isCustomFieldsLabelMissing({ fields: [field()], label: { fr: 'Animal' } })).toBe(false);
  });
});
