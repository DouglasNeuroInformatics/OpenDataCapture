import { toBasicISOString, toLocalISOString } from '@douglasneuroinformatics/libjs';
import { DEFAULT_DISPLAY_TIME_ZONE } from '@opendatacapture/schemas/setup';
import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

export function formatISODate(date: Date, zone: DisplayTimeZone) {
  return zone === 'local' ? toLocalISOString(date).slice(0, 10) : toBasicISOString(date);
}

/** A date input names a whole calendar day in the same time zone as the table. */
export function dateBoundary(day: string, bound: 'max' | 'min', zone: DisplayTimeZone) {
  if (!day) {
    return null;
  }
  const suffix = zone === 'UTC' ? 'Z' : '';
  if (bound === 'min') {
    return new Date(`${day}T00:00:00${suffix}`);
  }
  // 24:00 identifies the next midnight even where the last hour of this day occurs twice.
  return new Date(Date.parse(`${day}T24:00:00${suffix}`) - 1);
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
