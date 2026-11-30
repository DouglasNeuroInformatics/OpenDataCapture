import { replacer } from '@douglasneuroinformatics/libjs';
import { describe, expect, it } from 'vitest';

import { computeRecordFingerprint } from '../records.js';

const date = new Date('2024-12-04T00:00:00.000Z');
const record = { data: { score: 5, weight: 21.4 }, date, subjectId: 'Group$M001' };

const stored = (data: unknown) => JSON.parse(JSON.stringify(data, replacer)) as unknown;

/** The same object with its keys in reverse order, which an object literal cannot keep: the linter sorts them. */
const reversed = (value: { [key: string]: unknown }) => Object.fromEntries(Object.entries(value).reverse());

describe('computeRecordFingerprint', () => {
  it('should match records whose data lists the same fields in another order, so a form and a CSV agree', () => {
    const data = reversed({ score: 5, weight: 21.4 });
    expect(Object.keys(data)).toStrictEqual(['weight', 'score']);
    expect(computeRecordFingerprint({ ...record, data })).toBe(computeRecordFingerprint(record));
  });

  it('should sort the keys of nested objects too', () => {
    const ratings = { a: 2, b: 1 };
    expect(computeRecordFingerprint({ ...record, data: { ratings: reversed(ratings) } })).toBe(
      computeRecordFingerprint({ ...record, data: { ratings } })
    );
  });

  it('should tell apart records of another subject, date or data, so only exact repeats match', () => {
    const fingerprint = computeRecordFingerprint(record);
    expect(computeRecordFingerprint({ ...record, subjectId: 'Group$M002' })).not.toBe(fingerprint);
    expect(computeRecordFingerprint({ ...record, date: new Date('2024-12-05T00:00:00.000Z') })).not.toBe(fingerprint);
    expect(computeRecordFingerprint({ ...record, data: { score: 5, weight: 21.5 } })).not.toBe(fingerprint);
  });

  it('should keep array order significant, since a list is not a set of keys', () => {
    expect(computeRecordFingerprint({ ...record, data: { picks: [1, 2] } })).not.toBe(
      computeRecordFingerprint({ ...record, data: { picks: [2, 1] } })
    );
  });

  it('should match parsed data with the form the API stores it in, so a Date or Set compares with its stored copy', () => {
    const data = { seen: new Date('2024-12-01T10:00:00.000Z'), tags: new Set(['a', 'b']) };
    expect(computeRecordFingerprint({ ...record, data: stored(data) })).toBe(
      computeRecordFingerprint({ ...record, data })
    );
  });

  it('should not match a Date in the data with a bare string holding the same instant', () => {
    const instant = '2024-12-01T10:00:00.000Z';
    expect(computeRecordFingerprint({ ...record, data: { seen: instant } })).not.toBe(
      computeRecordFingerprint({ ...record, data: { seen: new Date(instant) } })
    );
  });
});
