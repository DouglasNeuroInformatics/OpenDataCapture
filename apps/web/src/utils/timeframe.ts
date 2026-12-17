import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

import { presetMinDate } from './collected-filter';

/** The timeframe a record listing can be narrowed to, as stored in the URL. */
type TimeframeKey = (typeof TIMEFRAME_KEYS)[number];

const TIMEFRAME_KEYS = ['all', 'pastMonth', 'pastYear'] as const;

/**
 * The earliest collection date a timeframe admits, or `null` for `all`, which admits every record.
 *
 * The bound is relative to now, so only the key is ever stored and the date is derived from it. A
 * link carrying an absolute date would still read "past year" months later while bounded to the
 * instant it was shared.
 */
function timeframeMinDate(key: TimeframeKey, zone?: DisplayTimeZone): Date | null {
  return presetMinDate(key, zone);
}

export { TIMEFRAME_KEYS, timeframeMinDate };
export type { TimeframeKey };
