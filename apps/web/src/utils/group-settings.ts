import type { GroupSettings } from '@opendatacapture/schemas/group';
import { isEqual } from 'lodash-es';

type GroupSettingsUpdate = Partial<GroupSettings>;

/**
 * The settings a form is submitting that differ from the ones it was seeded with, so an update carries
 * what the user changed and nothing else. The server merges what it is given into the stored settings,
 * so a key left out keeps whatever value it has there — including one another manager has written since
 * this form was seeded, which sending the whole set back would silently overwrite.
 *
 * A setting a group has never been given reads back as absent, and a field the user clears submits as
 * absent too, so the two are compared as one value — and a cleared setting is recorded as an explicit
 * null, which is what asks the server to store it as cleared. An absent key is a key left alone, and
 * `JSON.stringify` drops an undefined one, so recording it as undefined would read as success and
 * change nothing. A localized message is cleared one language at a time, so it counts as cleared once
 * no language is left holding a string.
 */
function changedGroupSettings(
  submitted: GroupSettingsUpdate,
  seeded: GroupSettingsUpdate
): GroupSettingsUpdate | undefined {
  const changed: GroupSettingsUpdate = {};
  const differs = (submittedValue: unknown, seededValue: unknown) => {
    return !isEqual(submittedValue ?? null, seededValue ?? null);
  };
  // A cleared language field submits as absent, which leaves the message object itself present with
  // nothing in it. `JSON.stringify` drops its undefined languages, so sending that object asks the
  // server to store an empty message where the user asked for none at all.
  const clearedWhenNoLanguageRemains = (message: GroupSettings['idValidationRegexErrorMessage']) => {
    return Object.values(message ?? {}).some((value) => typeof value === 'string') ? message : null;
  };
  if (differs(submitted.defaultIdentificationMethod, seeded.defaultIdentificationMethod)) {
    changed.defaultIdentificationMethod = submitted.defaultIdentificationMethod;
  }
  if (differs(submitted.idValidationRegex, seeded.idValidationRegex)) {
    changed.idValidationRegex = submitted.idValidationRegex ?? null;
  }
  const submittedErrorMessage = clearedWhenNoLanguageRemains(submitted.idValidationRegexErrorMessage);
  if (differs(submittedErrorMessage, clearedWhenNoLanguageRemains(seeded.idValidationRegexErrorMessage))) {
    changed.idValidationRegexErrorMessage = submittedErrorMessage;
  }
  if (differs(submitted.minimumAge, seeded.minimumAge)) {
    changed.minimumAge = submitted.minimumAge ?? null;
  }
  if (differs(submitted.seriesCompletionAnimation, seeded.seriesCompletionAnimation)) {
    changed.seriesCompletionAnimation = submitted.seriesCompletionAnimation ?? null;
  }
  if (differs(submitted.sessionInstrumentId, seeded.sessionInstrumentId)) {
    changed.sessionInstrumentId = submitted.sessionInstrumentId ?? null;
  }
  if (differs(submitted.subjectIdDisplayLength, seeded.subjectIdDisplayLength)) {
    changed.subjectIdDisplayLength = submitted.subjectIdDisplayLength ?? null;
  }
  // An update that names no settings leaves them alone, which is what an unchanged form means.
  return Object.keys(changed).length > 0 ? changed : undefined;
}

export type { GroupSettingsUpdate };

export { changedGroupSettings };
