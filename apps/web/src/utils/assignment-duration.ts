import { DEFAULT_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/assignment';
import { MAX_ASSIGNMENT_DURATION_DAYS } from '@opendatacapture/schemas/setup';

import { localDayFromToday } from './date-time';

/** Returns the whole-day count if `raw` is a valid duration, otherwise null. */
export const parseDurationDays = (raw: string): null | number => {
  const parsed = Number(raw);
  const isValid =
    raw.trim() !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_ASSIGNMENT_DURATION_DAYS;
  return isValid ? parsed : null;
};

/** The day a new remote assignment expires on by default, from the instance default or the built-in fallback. */
export const getDefaultExpiryDay = (defaultAssignmentDurationDays: null | number | undefined): string => {
  return localDayFromToday(defaultAssignmentDurationDays ?? DEFAULT_ASSIGNMENT_DURATION_DAYS);
};
