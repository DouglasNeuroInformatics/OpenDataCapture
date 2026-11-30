import { isPlainObject, replacer } from '@douglasneuroinformatics/libjs';

type RecordContent = {
  data: unknown;
  date: Date;
  subjectId: string;
};

function serializeWithSortedKeys(this: unknown, key: string, value: unknown): unknown {
  const serialized = replacer.call(this, key, value);
  if (!isPlainObject(serialized)) {
    return serialized;
  }
  // The keys of one object are distinct, so no two entries compare equal.
  return Object.fromEntries(Object.entries(serialized).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Equal for two records only when they hold the same subject, date and data. Object keys are sorted
 * and data goes through the same `replacer` the API stores it with, so a parsed `Date` or `Set` and
 * its stored form compare equal; array order still counts.
 */
export function computeRecordFingerprint({ data, date, subjectId }: RecordContent): string {
  return JSON.stringify({ data, date, subjectId }, serializeWithSortedKeys);
}
