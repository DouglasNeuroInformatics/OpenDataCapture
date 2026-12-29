import { toBasicISOString, toLocalISOString } from '@douglasneuroinformatics/libjs';
import { DEFAULT_DISPLAY_TIME_ZONE } from '@opendatacapture/schemas/setup';
import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

export function formatISODate(date: Date, zone: DisplayTimeZone) {
  return zone === 'local' ? toLocalISOString(date).slice(0, 10) : toBasicISOString(date);
}

/** The calendar day a number of days after today in the browser's time zone, as a date input holds it. */
export function localDayFromToday(days: number) {
  const now = new Date();
  return formatISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days), 'local');
}

/** The last instant of a calendar day. */
export function endOfDay(day: string, zone: DisplayTimeZone) {
  // 24:00 identifies the next midnight even where the last hour of this day occurs twice.
  return new Date(Date.parse(`${day}T24:00:00${zone === 'UTC' ? 'Z' : ''}`) - 1);
}

/** A date input names a whole calendar day in the same time zone as the table. */
export function dateBoundary(day: string, bound: 'max' | 'min', zone: DisplayTimeZone) {
  if (!day) {
    return null;
  }
  return bound === 'min' ? new Date(`${day}T00:00:00${zone === 'UTC' ? 'Z' : ''}`) : endOfDay(day, zone);
}

/** Keep the offset of the instant itself, including which occurrence of a repeated hour it was. */
export function formatTimestamp(date: Date, zone: DisplayTimeZone = DEFAULT_DISPLAY_TIME_ZONE) {
  if (zone === 'UTC') {
    return date.toISOString();
  }
  const offset = date.getTimezoneOffset();
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  return `${toLocalISOString(date)}${offset > 0 ? '-' : '+'}${hours}:${minutes}`;
}
