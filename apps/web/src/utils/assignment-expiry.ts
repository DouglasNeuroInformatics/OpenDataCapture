import type { $CreateAssignmentData, Assignment } from '@opendatacapture/schemas/assignment';
import { $TimeZone, resolveTimeZone } from '@opendatacapture/schemas/core';

import { endOfDay } from './date-time';

/** The API reads only years of four digits, and the last day of 9999 ends in the year 10000 west of UTC. */
const LATEST_EXPIRY = Date.parse('9999-12-31T23:59:59.999Z');

/** What is stored for an assignment set to expire on `day`: the end of that day where the browser is. */
export const toAssignmentExpiry = (day: string): Pick<$CreateAssignmentData, 'expiresAt' | 'expiryTimeZone'> => {
  // A browser may report no zone, or only an offset. The expiry is then the end of the day in UTC, which
  // is also where an assignment without a zone is shown.
  const { data: expiryTimeZone } = $TimeZone.safeParse(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const end = endOfDay(day, expiryTimeZone ? 'local' : 'UTC');
  return { expiresAt: new Date(Math.min(end.getTime(), LATEST_EXPIRY)), expiryTimeZone };
};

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
    timeZone: resolveTimeZone(expiryTimeZone)
  }).format(expiresAt);
};
