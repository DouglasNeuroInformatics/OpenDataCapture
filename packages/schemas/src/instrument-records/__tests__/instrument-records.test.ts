import { describe, expect, it } from 'vitest';

import {
  $CreateInstrumentRecordData,
  $FindUploadDuplicatesData,
  $InstrumentRecord,
  $InstrumentRecordFile,
  $InstrumentRecordFiles,
  $InstrumentRecordSummary,
  $LinearRegressionResults,
  $UpdateInstrumentRecordData,
  $UploadDuplicates,
  $UploadInstrumentRecordsData
} from '../instrument-records.js';

const nextYear = new Date(Date.now() + 365 * 86_400_000);

describe('$CreateInstrumentRecordData', () => {
  it('should accept the required fields with the optional ones omitted', () => {
    expect(
      $CreateInstrumentRecordData.safeParse({
        data: { value: 1 },
        date: '2024-01-01T00:00:00.000Z',
        instrumentId: 'instrument-1',
        sessionId: 'session-1',
        subjectId: 'subject-1'
      }).success
    ).toBe(true);
  });
  // Only the gateway synchronizer may link a record to an assignment. A client that still sends the
  // key is accepted as before, and the key never reaches the service.
  it('should strip an assignmentId, so no client can attach a record to an assignment', () => {
    const result = $CreateInstrumentRecordData.safeParse({
      assignmentId: 'assignment-1',
      data: { value: 1 },
      date: '2024-01-01T00:00:00.000Z',
      instrumentId: 'instrument-1',
      sessionId: 'session-1',
      subjectId: 'subject-1'
    });
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty('assignmentId');
  });
  it('should reject a value missing instrumentId', () => {
    expect(
      $CreateInstrumentRecordData.safeParse({
        data: { value: 1 },
        date: '2024-01-01T00:00:00.000Z',
        sessionId: 'session-1',
        subjectId: 'subject-1'
      }).success
    ).toBe(false);
  });
  it.each([null, '', '2024-01-01'])('should reject %j as the date, rather than record some other moment', (date) => {
    expect(
      $CreateInstrumentRecordData.safeParse({
        data: { value: 1 },
        date,
        instrumentId: 'instrument-1',
        sessionId: 'session-1',
        subjectId: 'subject-1'
      }).success
    ).toBe(false);
  });
  it('should reject a future date, since a record is dated when its data was collected', () => {
    const result = $CreateInstrumentRecordData.safeParse({
      data: { value: 1 },
      date: nextYear,
      instrumentId: 'instrument-1',
      sessionId: 'session-1',
      subjectId: 'subject-1'
    });
    expect(result.error?.issues).toMatchObject([{ path: ['date'] }]);
  });
});

describe('$UpdateInstrumentRecordData', () => {
  it('should accept a record data', () => {
    expect($UpdateInstrumentRecordData.safeParse({ data: { value: 1 } }).success).toBe(true);
  });
  it('should accept an array data', () => {
    expect($UpdateInstrumentRecordData.safeParse({ data: [1, 2, 3] }).success).toBe(true);
  });
  it.each([
    ['Date', '2024-01-01T00:00:00.000Z'],
    ['Set', ['a']]
  ])('should accept a serialized %s as a record returns it', (__deserializedType, value) => {
    const field = { __deserializedType, __isSerializedType: true, value };
    expect($UpdateInstrumentRecordData.safeParse({ data: { field } }).success).toBe(true);
  });
  // Reviving reads a null date as 1970 and throws on a set that is not a list.
  it.each([
    ['Date', null],
    ['Date', '2024-01-01'],
    ['Set', 5],
    ['Set', 'abc']
  ])('should reject a serialized %s holding %j, wherever it is nested', (__deserializedType, value) => {
    const field = { __deserializedType, __isSerializedType: true, value };
    expect($UpdateInstrumentRecordData.safeParse({ data: { field } }).success).toBe(false);
    expect($UpdateInstrumentRecordData.safeParse({ data: [{ nested: [field] }] }).success).toBe(false);
  });
});

describe('$UploadInstrumentRecordsData', () => {
  it('should accept a list of records with the optional fields omitted', () => {
    expect(
      $UploadInstrumentRecordsData.safeParse({
        instrumentId: 'instrument-1',
        records: [{ data: { value: 1 }, date: '2024-01-01T00:00:00.000Z', subjectId: 'subject-1' }]
      }).success
    ).toBe(true);
  });

  it('should name the row of a record dated in the future', () => {
    const result = $UploadInstrumentRecordsData.safeParse({
      instrumentId: 'instrument-1',
      records: [
        { data: { value: 1 }, date: '2024-01-01T00:00:00.000Z', subjectId: 'subject-1' },
        { data: { value: 1 }, date: nextYear, subjectId: 'subject-1' }
      ]
    });
    expect(result.error?.issues).toMatchObject([{ path: ['records', 1, 'date'] }]);
  });
});

describe('$FindUploadDuplicatesData', () => {
  const upload = {
    groupId: 'group-1',
    instrumentId: 'instrument-1',
    records: [{ data: { value: 1 }, date: '2024-01-01T00:00:00.000Z', subjectId: 'subject-1' }]
  };

  it('should accept the rows of an upload', () => {
    expect($FindUploadDuplicatesData.safeParse(upload).success).toBe(true);
  });

  it('should strip the username, which names no part of a row', () => {
    expect($FindUploadDuplicatesData.parse({ ...upload, username: 'jane' })).not.toHaveProperty('username');
  });

  it('should reject a row without a date', () => {
    const records = [{ data: { value: 1 }, subjectId: 'subject-1' }];
    expect($FindUploadDuplicatesData.safeParse({ ...upload, records }).success).toBe(false);
  });
});

describe('$UploadDuplicates', () => {
  it('should accept row positions', () => {
    expect($UploadDuplicates.safeParse({ existingRowIndexes: [0, 4] }).success).toBe(true);
  });

  it('should accept null, which says the rows were not compared rather than that none matched', () => {
    expect($UploadDuplicates.safeParse({ existingRowIndexes: null }).success).toBe(true);
  });

  it.each([[-1], [1.5]])('should reject %j as a row position', (index) => {
    expect($UploadDuplicates.safeParse({ existingRowIndexes: [index] }).success).toBe(false);
  });
});

describe('$InstrumentRecord', () => {
  it('should accept a record with only its required fields', () => {
    expect(
      $InstrumentRecord.safeParse({
        createdAt: '2024-01-01T00:00:00.000Z',
        data: { value: 1 },
        date: '2024-01-01T00:00:00.000Z',
        id: 'record-1',
        instrumentId: 'instrument-1',
        sessionId: 'session-1',
        subjectId: 'subject-1',
        updatedAt: '2024-01-01T00:00:00.000Z'
      }).success
    ).toBe(true);
  });
  it('should accept a future date, so a record stored before they were refused can still be read', () => {
    expect(
      $InstrumentRecord.safeParse({
        createdAt: '2024-01-01T00:00:00.000Z',
        data: { value: 1 },
        date: nextYear,
        id: 'record-1',
        instrumentId: 'instrument-1',
        sessionId: 'session-1',
        subjectId: 'subject-1',
        updatedAt: '2024-01-01T00:00:00.000Z'
      }).success
    ).toBe(true);
  });
  it('should reject a record missing sessionId', () => {
    expect(
      $InstrumentRecord.safeParse({
        createdAt: '2024-01-01T00:00:00.000Z',
        data: { value: 1 },
        date: '2024-01-01T00:00:00.000Z',
        id: 'record-1',
        instrumentId: 'instrument-1',
        subjectId: 'subject-1',
        updatedAt: '2024-01-01T00:00:00.000Z'
      }).success
    ).toBe(false);
  });

  it('should read a null measure as no value, since a measure that computes NaN is stored as null', () => {
    const result = $InstrumentRecord.safeParse({
      computedMeasures: { accuracy: null, total: 3, trials: [{ correct: true, rt: null }] },
      createdAt: '2024-01-01T00:00:00.000Z',
      data: { value: 1 },
      date: '2024-01-01T00:00:00.000Z',
      id: 'record-1',
      instrumentId: 'instrument-1',
      sessionId: 'session-1',
      subjectId: 'subject-1',
      updatedAt: '2024-01-01T00:00:00.000Z'
    });
    expect(result.data?.computedMeasures).toStrictEqual({
      accuracy: undefined,
      total: 3,
      trials: [{ correct: true, rt: undefined }]
    });
  });

  describe('session metadata', () => {
    const base = {
      createdAt: '2024-01-01T00:00:00.000Z',
      data: { value: 1 },
      date: '2024-01-01T00:00:00.000Z',
      id: 'record-1',
      instrumentId: 'instrument-1',
      sessionId: 'session-1',
      subjectId: 'subject-1',
      updatedAt: '2024-01-01T00:00:00.000Z'
    };
    it('should accept the data collection method on the session, which is the column the datahub renders', () => {
      const result = $InstrumentRecord.safeParse({ ...base, session: { type: 'REMOTE', user: { username: 'alice' } } });
      expect(result.success).toBe(true);
      expect(result.data?.session?.type).toBe('REMOTE');
    });
    // A record whose session was deleted reads back without a type, which must not fail the response.
    it('should accept a null collection method', () => {
      expect($InstrumentRecord.safeParse({ ...base, session: { type: null, user: null } }).success).toBe(true);
    });
    it('should reject a collection method that is not a session type', () => {
      expect($InstrumentRecord.safeParse({ ...base, session: { type: 'IN_CLINIC' } }).success).toBe(false);
    });
  });
});

describe('$InstrumentRecordSummary', () => {
  const base = {
    instrumentId: 'instrument-1',
    lastCollectedAt: '2024-01-01T00:00:00.000Z',
    recordCount: 5,
    subjectCount: 3
  };
  it('should accept a summary and convert its collection date to a Date', () => {
    const result = $InstrumentRecordSummary.safeParse(base);
    expect(result.success).toBe(true);
    expect(result.data?.lastCollectedAt).toStrictEqual(new Date('2024-01-01'));
  });
  // An instrument accessible to the caller but never collected has no date to report.
  it('should accept a null collection date', () => {
    expect($InstrumentRecordSummary.safeParse({ ...base, lastCollectedAt: null }).success).toBe(true);
  });
  it('should reject a negative count, which no aggregation can legitimately produce', () => {
    expect($InstrumentRecordSummary.safeParse({ ...base, recordCount: -1 }).success).toBe(false);
  });
  it('should reject a fractional subject count, since subjects are counted not measured', () => {
    expect($InstrumentRecordSummary.safeParse({ ...base, subjectCount: 1.5 }).success).toBe(false);
  });
});

describe('$LinearRegressionResults', () => {
  it('should accept a record of measure name to intercept, slope and stdErr', () => {
    expect($LinearRegressionResults.safeParse({ score: { intercept: 0, slope: 1, stdErr: 0.5 } }).success).toBe(true);
  });
});

describe('$InstrumentRecordFile', () => {
  it('should accept a presigned file with an expiry and URL', () => {
    expect(
      $InstrumentRecordFile.safeParse({
        exp: 1700000000,
        name: 'file.txt',
        size: 100,
        url: 'https://example.org/file.txt'
      }).success
    ).toBe(true);
  });
});

describe('$InstrumentRecordFiles', () => {
  it('should accept a record of field name to an array of presigned files', () => {
    expect(
      $InstrumentRecordFiles.safeParse({
        upload: [{ exp: 1700000000, name: 'file.txt', size: 100, url: 'https://example.org/file.txt' }]
      }).success
    ).toBe(true);
  });
});
