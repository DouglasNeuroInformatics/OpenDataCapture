import { z } from 'zod/v4';

import { $AuthoredLocalizedString, $LocalizedString } from '../core/core.js';
import { $SubjectIdentificationMethod } from '../subject/subject.js';

import type { SubjectIdentificationMethod } from '../subject/subject.js';

// ── Internal helpers (must precede all exports for import/exports-last) ───────

const CUSTOM_FIELDS_MAX_FIELD_COUNT = 10;

const CUSTOM_FIELD_MAX_VALUE_LENGTH = 200;

/**
 * A field's pattern must accept the whole normalized value, never a part of it, and is read with
 * the `u` flag so a class like `\p{L}` means what it says. Saving a pattern compiles it this same
 * way, so a pattern that is stored is one this can compile.
 */
function compileCustomFieldPattern(pattern: string): RegExp {
  return new RegExp(`^(?:${pattern})$`, 'u');
}

function isCompilableCustomFieldPattern(pattern: string) {
  try {
    compileCustomFieldPattern(pattern);
    return true;
  } catch {
    return false;
  }
}

const $CustomIdentificationField = z.object({
  description: $LocalizedString.nullish(),
  label: $AuthoredLocalizedString,
  pattern: z.string().min(1).refine(isCompilableCustomFieldPattern, 'Must be a valid regular expression'),
  patternErrorMessage: $LocalizedString.nullish()
});

// Every field is required, so a subject has exactly one id; an optional field would give it two.
const $CustomFieldsDefinitionData = z.object({
  fields: z.array($CustomIdentificationField).min(1).max(CUSTOM_FIELDS_MAX_FIELD_COUNT),
  label: $AuthoredLocalizedString
});

// The server adds the salt and the iteration count when a definition is first saved, and the
// revision; no client supplies any of them.
const $CustomFieldsDefinition = $CustomFieldsDefinitionData.extend({
  iterations: z.number().int().positive(),
  /**
   * Different after every change to the fields until a subject is identified by them, and the same from
   * then on, when their number and order can no longer change. Starting a session for a subject identified by
   * them sends it back, so an id derived from an earlier definition is refused.
   */
  revision: z.string(),
  salt: z.string()
});

// A tuple, so the type carries what the schema checks: a form can always fall back to the first.
const $OfferedSubjectIdentificationMethods = z
  .tuple([$SubjectIdentificationMethod], $SubjectIdentificationMethod)
  .refine((methods) => new Set(methods).size === methods.length, 'Each method may be offered only once');

/** What an instance offers until an administrator chooses otherwise. */
const DEFAULT_OFFERED_SUBJECT_IDENTIFICATION_METHODS: z.infer<typeof $OfferedSubjectIdentificationMethods> = [
  'CUSTOM_ID',
  'PERSONAL_INFO'
];

const $SubjectIdentificationSettings = z.object({
  customFields: $CustomFieldsDefinition.nullable(),
  /** Once a subject has an id derived from the fields, their number and order can never change. */
  isCustomFieldsLocked: z.boolean(),
  /** Whether the first and last name of a new subject are saved. */
  isNameSavingEnabled: z.boolean(),
  offeredMethods: $OfferedSubjectIdentificationMethods
});

const $UpdateSubjectIdentificationSettingsData = z
  .object({
    customFields: $CustomFieldsDefinitionData.nullable(),
    /**
     * Whether the field list was locked when the definition this update was composed against was
     * read. Fields have no identity but their position, so the server rejects the write when the list
     * has locked since: a draft composed unlocked may have reordered it.
     */
    expectedIsCustomFieldsLocked: z.boolean(),
    /**
     * How many subjects the administrator was told have a name saved when they confirmed turning the
     * saving of names off. The server refuses to delete any other number of names. Left out, it
     * deletes however many there are.
     */
    expectedSavedNameCount: z.number().int().nonnegative().optional(),
    /**
     * Left out, the stored setting stays as it is. False deletes every saved name, so a client sends
     * it only when an administrator turns the setting off, never to repeat what it read earlier.
     */
    isNameSavingEnabled: z.boolean().optional(),
    offeredMethods: $OfferedSubjectIdentificationMethods
  })
  .check((ctx) => {
    if (ctx.value.offeredMethods.includes('CUSTOM_FIELDS') && !ctx.value.customFields) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value.offeredMethods,
        message: 'Custom fields can be offered only once they are defined',
        path: ['offeredMethods']
      });
    }
  });

/** How many subjects are identified by each method, told apart by the shape of their ids. */
const $SubjectIdentificationCounts = z.object({
  CUSTOM_FIELDS: z.number().int().nonnegative(),
  CUSTOM_ID: z.number().int().nonnegative(),
  PERSONAL_INFO: z.number().int().nonnegative()
} satisfies { [K in SubjectIdentificationMethod]: z.ZodType<number> });

/** How many subjects have a first or last name saved, whichever method identifies them. */
const $SavedSubjectNamesSummary = z.object({
  subjectCount: z.number().int().nonnegative()
});

type CustomIdentificationField = z.infer<typeof $CustomIdentificationField>;

type CustomFieldsDefinitionData = z.infer<typeof $CustomFieldsDefinitionData>;

type CustomFieldsDefinition = z.infer<typeof $CustomFieldsDefinition>;

type SubjectIdentificationSettings = z.infer<typeof $SubjectIdentificationSettings>;

type SubjectIdentificationCounts = z.infer<typeof $SubjectIdentificationCounts>;

type SavedSubjectNamesSummary = z.infer<typeof $SavedSubjectNamesSummary>;

type $UpdateSubjectIdentificationSettingsData = z.infer<typeof $UpdateSubjectIdentificationSettingsData>;

export {
  $CustomFieldsDefinitionData,
  $CustomIdentificationField,
  $SavedSubjectNamesSummary,
  $SubjectIdentificationCounts,
  $SubjectIdentificationSettings,
  $UpdateSubjectIdentificationSettingsData,
  compileCustomFieldPattern,
  CUSTOM_FIELD_MAX_VALUE_LENGTH,
  CUSTOM_FIELDS_MAX_FIELD_COUNT,
  DEFAULT_OFFERED_SUBJECT_IDENTIFICATION_METHODS
};

export type {
  CustomFieldsDefinition,
  CustomFieldsDefinitionData,
  CustomIdentificationField,
  SavedSubjectNamesSummary,
  SubjectIdentificationCounts,
  SubjectIdentificationSettings
};
