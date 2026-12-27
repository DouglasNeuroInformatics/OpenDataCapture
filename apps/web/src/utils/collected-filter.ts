import { toLocalISOString } from '@douglasneuroinformatics/libjs';
import { DEFAULT_DISPLAY_TIME_ZONE } from '@opendatacapture/schemas/setup';
import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

import { dateBoundary, formatISODate } from './date-time';

/** A named window over the collection date, or an explicit one the user typed */
type CollectedPreset =
  | 'all'
  | 'custom'
  | 'pastMonth'
  | 'pastSixMonths'
  | 'pastThreeMonths'
  | 'pastTwoYears'
  | 'pastWeek'
  | 'pastYear';

type CollectedFilter = {
  max: Date | null;
  min: Date | null;
  preset: CollectedPreset;
};

const DEFAULT_COLLECTED_FILTER: CollectedFilter = { max: null, min: null, preset: 'all' };

const MONTHS = {
  pastMonth: 1,
  pastSixMonths: 6,
  pastThreeMonths: 3,
  pastTwoYears: 24,
  pastYear: 12
};

/** Keep the same wall-clock time across daylight saving transitions in the selected zone. */
function presetMinDate(preset: CollectedPreset, zone: DisplayTimeZone = DEFAULT_DISPLAY_TIME_ZONE): Date | null {
  if (preset === 'all' || preset === 'custom') {
    return null;
  }
  const now = new Date();
  // The zone's wall clock, held as though it were UTC so that one calculation serves both zones
  const date = zone === 'local' ? new Date(`${toLocalISOString(now)}Z`) : now;
  if (preset === 'pastWeek') {
    date.setUTCDate(date.getUTCDate() - 7);
  } else {
    const day = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() - MONTHS[preset]);
    // A shorter month overflows into the one after it, and day 0 goes back to its last day
    if (date.getUTCDate() !== day) {
      date.setUTCDate(0);
    }
  }
  return zone === 'local' ? new Date(date.toISOString().slice(0, -1)) : date;
}

/**
 * Whether a row's collection date falls in the chosen window. A row with nothing collected cannot
 * satisfy a window, but must survive "any time".
 */
function matchesCollectedFilter(value: Date | null | undefined, filter: CollectedFilter): boolean {
  if (!value) {
    return filter.preset === 'all';
  }
  if (filter.min && value < filter.min) {
    return false;
  }
  return !(filter.max && value > filter.max);
}

/**
 * The filter a preset selection produces. A preset owns both bounds; only `custom` leaves them to
 * the user, and it starts from whatever window the preset had so the dates are a nudge, not blank.
 */
function selectCollectedPreset(
  preset: CollectedPreset,
  previous: CollectedFilter,
  zone: DisplayTimeZone = DEFAULT_DISPLAY_TIME_ZONE
): CollectedFilter {
  if (preset !== 'custom') {
    return { max: null, min: presetMinDate(preset, zone), preset };
  }
  if (previous.preset === 'custom') {
    return previous;
  }
  const min = previous.min ?? presetMinDate(previous.preset, zone);
  return { max: null, min: min && dateBoundary(formatISODate(min, zone), 'min', zone), preset };
}

export { DEFAULT_COLLECTED_FILTER, matchesCollectedFilter, presetMinDate, selectCollectedPreset };
export type { CollectedFilter, CollectedPreset };
