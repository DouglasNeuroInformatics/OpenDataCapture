import type { Assignment } from '@opendatacapture/schemas/assignment';
import { $TimeZone } from '@opendatacapture/schemas/core';

import { endOfDay } from './date-time';

/** A time zone this browser knows, or else UTC. */
const $KnownTimeZone = $TimeZone.catch('UTC');

/** What is stored for an assignment set to expire on `day`: the end of that day where the browser is. */
export const toAssignmentExpiry = (day: string): { expiresAt: Date; expiryTimeZone: string } => ({
  expiresAt: endOfDay(day, 'local'),
  // A browser that cannot tell where it is runs on UTC, and names its zone `Etc/Unknown` or not at all.
  expiryTimeZone: $KnownTimeZone.parse(Intl.DateTimeFormat().resolvedOptions().timeZone)
});

/**
 * The day an assignment was set to expire on, as `YYYY-MM-DD`. It is the same for every reader, so it
 * ignores both their time zone and the instance's display setting. An assignment without a time zone, or
 * with one added since this browser was released, reads as its UTC day.
 */
export const getExpiryDay = ({
  expiresAt,
  expiryTimeZone
}: Pick<Assignment, 'expiresAt' | 'expiryTimeZone'>): string => {
  // Swedish writes a short date as `YYYY-MM-DD`.
  return new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeZone: $KnownTimeZone.parse(expiryTimeZone)
  }).format(expiresAt);
};
