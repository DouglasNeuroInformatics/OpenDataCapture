import type { InstrumentKind, InstrumentMeasureValue } from '@opendatacapture/runtime-core';
import { z } from 'zod/v4';

import { $BaseModel, $CollectionDate, $DateLike, $Json } from '../core/core.js';
import { $InstrumentMeasureValue } from '../instrument/instrument.js';
import { $SessionType } from '../session/session.js';
import { $FileMetadata } from '../storage/storage.js';

import type { SessionType } from '../session/session.js';

/** The JSON form of a date or set in record data, which the libjs `reviver` turns back without checking `value`. */
const $SerializedValue = z.discriminatedUnion('__deserializedType', [
  z.object({ __deserializedType: z.literal('Date'), value: z.iso.datetime({ offset: true }) }),
  z.object({ __deserializedType: z.literal('Set'), value: z.array(z.unknown()) })
]);

const hasOnlyValidSerializedValues = (data: unknown): boolean => {
  if (typeof data !== 'object' || data === null) {
    return true;
  }
  if ('__isSerializedType' in data && !$SerializedValue.safeParse(data).success) {
    return false;
  }
  return Object.values(data).every(hasOnlyValidSerializedValues);
};

export type $CreateInstrumentRecordData = z.infer<typeof $CreateInstrumentRecordData>;
export const $CreateInstrumentRecordData = z.object({
  data: $Json,
  date: $CollectionDate,
  groupId: z.string().optional(),
  instrumentId: z.string(),
  seriesInstrumentId: z.string().optional(),
  sessionId: z.string(),
  subjectId: z.string()
});

export type $UpdateInstrumentRecordData = z.infer<typeof $UpdateInstrumentRecordData>;
export const $UpdateInstrumentRecordData = z.object({
  data: z
    .union([z.record(z.string(), z.any()), z.array(z.any())])
    .refine(
      hasOnlyValidSerializedValues,
      'A serialized date must hold an ISO 8601 date-time, and a serialized set a list'
    )
});

export type $UploadInstrumentRecordsData = z.infer<typeof $UploadInstrumentRecordsData>;
export const $UploadInstrumentRecordsData = z.object({
  groupId: z.string().optional(),
  instrumentId: z.string(),
  records: z.array(
    z.object({
      data: $Json,
      date: $CollectionDate,
      subjectId: z.string()
    })
  ),
  username: z.string().optional()
});

export type $FindUploadDuplicatesData = z.infer<typeof $FindUploadDuplicatesData>;
export const $FindUploadDuplicatesData = $UploadInstrumentRecordsData.omit({ username: true });

export type UploadDuplicates = z.infer<typeof $UploadDuplicates>;
export const $UploadDuplicates = z.object({
  /**
   * Positions in the upload's `records` of the rows that match a record its group already holds, or
   * null when the caller cannot read that group's records and so nothing was compared
   */
  existingRowIndexes: z.array(z.int().nonnegative()).nullable()
});

export type CreateInstrumentRecordData = z.infer<typeof $CreateInstrumentRecordData>;

export type UploadInstrumentRecordsData = z.infer<typeof $UploadInstrumentRecordsData>;

export const $InstrumentRecord = $BaseModel.extend({
  assignmentId: z.string().nullish(),
  computedMeasures: z.record(z.string(), $InstrumentMeasureValue).nullish(),
  data: z.unknown(),
  date: $DateLike,
  groupId: z.string().nullish(),
  instrumentId: z.string(),
  pending: z.boolean().nullish(),
  seriesInstrumentId: z.string().nullish(),
  /**
   * The session that collected this record, resolved server-side so clients need not join sessions
   * themselves. `type` is the data collection method.
   */
  session: z
    .object({
      type: $SessionType.nullish(),
      user: z
        .object({
          username: z.string().nullish()
        })
        .nullish()
    })
    .nullish(),
  sessionId: z.string(),
  subjectId: z.string()
});

export type InstrumentRecord = z.infer<typeof $InstrumentRecord>;

export type InstrumentRecordsExport = {
  groupId: string;
  instrumentEdition: number;
  instrumentName: string;
  measure: string;
  /** The id of the series instrument that orchestrated collection, or null if collected individually */
  seriesId: null | string;
  /** The title of that series instrument, or null if collected individually */
  seriesName: null | string;
  sessionDate: null | string;
  sessionId: string;
  sessionType: SessionType;
  subjectAge: null | number;
  subjectId: string;
  subjectSex: null | string;
  timestamp: string;
  username: string;
  value: InstrumentMeasureValue;
}[];

export const $LinearRegressionResults = z.record(
  z.string(),
  z.object({
    intercept: z.number(),
    slope: z.number(),
    stdErr: z.number()
  })
);

export type LinearRegressionResults = z.infer<typeof $LinearRegressionResults>;

export type InstrumentRecordQueryParams = {
  groupId?: string;
  instrumentId?: string;
  kind?: InstrumentKind;
  minDate?: Date;
  /** Every record a series orchestrated, which spans the scalar instruments it composes */
  seriesInstrumentId?: string;
  subjectId?: string;
};

export type $InstrumentRecordFile = z.infer<typeof $InstrumentRecordFile>;
export const $InstrumentRecordFile = $FileMetadata.omit({ location: true }).extend({
  exp: z.int(),
  url: z.url()
});

export type $InstrumentRecordFiles = z.infer<typeof $InstrumentRecordFiles>;
export const $InstrumentRecordFiles = z.record(z.string(), z.array($InstrumentRecordFile));

export type InstrumentRecordSummary = z.infer<typeof $InstrumentRecordSummary>;
export const $InstrumentRecordSummary = z.object({
  instrumentId: z.string(),
  /** The most recent record date, or null for an instrument whose records all lack one */
  lastCollectedAt: $DateLike.nullable(),
  recordCount: z.int().nonnegative(),
  /** Distinct subjects, not records — a subject completing an instrument twice counts once */
  subjectCount: z.int().nonnegative()
});

export type SubjectRecordSummary = z.infer<typeof $SubjectRecordSummary>;
export const $SubjectRecordSummary = $InstrumentRecordSummary
  .omit({
    instrumentId: true,
    subjectCount: true
  })
  .extend({ subjectId: z.string() });
