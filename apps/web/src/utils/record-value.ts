import { toBasicISOString } from '@douglasneuroinformatics/libjs';
import type { DisplayTimeZone } from '@opendatacapture/schemas/setup';

import { formatTimestamp } from './date-time';

const DAY_MS = 86_400_000;
const FIXED_COLUMN_PREFIX = '__';

const formatSet = (value: ReadonlySet<unknown>): string => Array.from(value, String).join(', ');

const isUTCMidnight = (date: Date): boolean => date.getTime() % DAY_MS === 0;

export function stringifyRecord(value: unknown, zone?: DisplayTimeZone, space?: number) {
  return JSON.stringify(
    value,
    function (this: { [key: string]: unknown }, key, nested: unknown) {
      // Date.toJSON runs before the replacer. Inspect the original so text that looks like a date stays text.
      const original = this[key];
      if (original instanceof Date && !isUTCMidnight(original)) {
        return formatTimestamp(original, zone);
      }
      return nested instanceof Set ? formatSet(nested) : nested;
    },
    space
  );
}

/** Collect every measure and user column key across a set of records, in first-seen order. */
export const extractRecordColumnKeys = (records: readonly { [key: string]: unknown }[]): string[] => {
  const keys = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (!key.startsWith(FIXED_COLUMN_PREFIX)) {
        keys.add(key);
      }
    }
  }
  return Array.from(keys);
};

/** Format a revived record field for a wide or long tabular export cell. */
export const serializeExportValue = (value: unknown, zone?: DisplayTimeZone): boolean | null | number | string => {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return isUTCMidnight(value) ? toBasicISOString(value) : formatTimestamp(value, zone);
  }
  if (value instanceof Set) {
    return formatSet(value);
  }
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return value;
  }
  return stringifyRecord(value, zone);
};

/** A missing answer leaves a blank cell, whereas an explicit null is visible in the table. */
export const formatRecordValue = (value: unknown, zone?: DisplayTimeZone): string => {
  return value === undefined ? '' : String(serializeExportValue(value, zone));
};
