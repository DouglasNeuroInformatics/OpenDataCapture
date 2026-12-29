import { cpus } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

import { replacer, reviver, RuntimeException } from '@douglasneuroinformatics/libjs';
import { InjectModel, InjectPrismaClient, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { linearRegression } from '@douglasneuroinformatics/libstats';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException
} from '@nestjs/common';
import { computeRecordFingerprint, translateInstrument } from '@opendatacapture/instrument-utils';
import type {
  AnyInstrument,
  FormInstrument,
  InstrumentValidationSchema,
  Json,
  ScalarInstrument
} from '@opendatacapture/runtime-core';
import type {
  $FindUploadDuplicatesData,
  CreateInstrumentRecordData,
  InstrumentRecord,
  InstrumentRecordQueryParams,
  InstrumentRecordsExport,
  InstrumentRecordSummary,
  LinearRegressionResults,
  SubjectRecordSummary,
  UploadDuplicates,
  UploadInstrumentRecordsData
} from '@opendatacapture/schemas/instrument-records';
import { Prisma } from '@prisma/client';
import type { InstrumentRecord as PrismaInstrumentRecord } from '@prisma/client';
import { isNumber, isPlainObject, mergeWith, pickBy, uniqBy } from 'lodash-es';

import { AuditLogger } from '@/audit/audit.logger';
import { changedDataFields } from '@/audit/audit.utils';
import { accessibleQuery, forcedAppSubject } from '@/auth/ability.utils';
import type { AppAbility } from '@/auth/auth.types';
import type { RuntimePrismaClient } from '@/core/prisma';
import type { EntityOperationOptions } from '@/core/types';
import { GroupsService } from '@/groups/groups.service';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SessionsService } from '@/sessions/sessions.service';
import { StorageService } from '@/storage/storage.service';
import { SubjectsService } from '@/subjects/subjects.service';
import { UsersService } from '@/users/users.service';

import { InstrumentMeasuresService } from './instrument-measures.service';
import { NOT_PENDING } from './instrument-records.utils';

import type {
  BeginChunkProcessingMessage,
  InitInstruments,
  InitMessage,
  RecordType,
  WorkerMessage
} from './thread-types';

/**
 * `assignmentId` is not part of the public create schema, so only a caller inside the API, the
 * gateway synchronizer, can link a record to the assignment it was collected for.
 */
type CreateInstrumentRecordInput = CreateInstrumentRecordData & { assignmentId?: string };

type CreateInstrumentRecordOptions = EntityOperationOptions & {
  /** The transaction to create the record in, which may be the one that created its session. */
  transaction?: Pick<RuntimePrismaClient, 'instrumentRecord' | 'session'>;
};

type RecordSummaryFold = Map<string, { lastCollectedAt: Date | null; recordCount: number; subjectIds: Set<string> }>;

/**
 * Projects a fold keyed by instrument id into the wire shape, replacing the subject id set with its
 * size. Shared by the per-instrument and per-series summaries, which differ only in what they keyed
 * the fold on.
 */
function toInstrumentSummaries(summaries: RecordSummaryFold): InstrumentRecordSummary[] {
  return Array.from(summaries, ([instrumentId, summary]) => ({
    instrumentId,
    lastCollectedAt: summary.lastCollectedAt,
    recordCount: summary.recordCount,
    subjectCount: summary.subjectIds.size
  }));
}

@Injectable()
export class InstrumentRecordsService {
  constructor(
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
    private readonly loggingService: LoggingService,
    @InjectModel('InstrumentRecord') private readonly instrumentRecordModel: Model<'InstrumentRecord'>,
    @InjectModel('Session') private readonly sessionModel: Model<'Session'>,
    private readonly auditLogger: AuditLogger,
    private readonly groupsService: GroupsService,
    private readonly usersService: UsersService,
    private readonly instrumentMeasuresService: InstrumentMeasuresService,
    private readonly instrumentsService: InstrumentsService,
    private readonly sessionsService: SessionsService,
    private readonly storageService: StorageService,
    private readonly subjectsService: SubjectsService
  ) {}

  /** Throws exactly as `create` does for an instrument no record is made of: a series only orchestrates others. */
  assertRecordable<TInstrument extends AnyInstrument & { id: string }>(
    instrument: TInstrument
  ): asserts instrument is Exclude<TInstrument, { kind: 'SERIES' }> {
    if (instrument.kind === 'SERIES') {
      throw new UnprocessableEntityException(
        `Cannot create instrument record for series instrument '${instrument.id}'`
      );
    }
  }

  async count(
    filter: Prisma.InstrumentRecordWhereInput = {},
    { ability }: EntityOperationOptions = {}
  ): Promise<number> {
    return this.instrumentRecordModel.count({
      where: { AND: [accessibleQuery(ability, 'read', 'InstrumentRecord'), NOT_PENDING, filter] }
    });
  }

  async create(
    {
      assignmentId,
      data: rawData,
      date,
      groupId,
      instrumentId,
      seriesInstrumentId,
      sessionId,
      subjectId
    }: CreateInstrumentRecordInput,
    { transaction, ...options }: CreateInstrumentRecordOptions = {}
  ): Promise<InstrumentRecord> {
    if (groupId) {
      await this.groupsService.findById(groupId, options);
    }
    const instrumentGroupIds = groupId ? [groupId] : undefined;
    const instrument = await this.instrumentsService.findById(instrumentId, options, instrumentGroupIds);
    this.assertRecordable(instrument);
    if (instrument.kind === 'FILE' && !this.storageService.isEnabled) {
      throw new ServiceUnavailableException(
        `Cannot create instrument record for file instrument '${instrument.id}': file storage is not configured`
      );
    }

    // When the record was collected through a series instrument, verify the reference points at an
    // actual series before persisting it in the record's metadata.
    if (seriesInstrumentId) {
      const seriesInstrument = await this.instrumentsService.findById(seriesInstrumentId, options, instrumentGroupIds);
      if (seriesInstrument.kind !== 'SERIES') {
        throw new UnprocessableEntityException(
          `Instrument '${seriesInstrumentId}' referenced as seriesInstrumentId is not a series instrument`
        );
      }
    }

    await this.subjectsService.findById(subjectId);
    await this.sessionsService.findById(sessionId, { transaction });

    const data = this.parseData(instrument, rawData);

    return (transaction?.instrumentRecord ?? this.instrumentRecordModel).create({
      data: {
        assignment: assignmentId
          ? {
              connect: { id: assignmentId }
            }
          : undefined,
        computedMeasures: instrument.measures
          ? this.instrumentMeasuresService.computeMeasures(instrument.measures, data)
          : null,
        data: this.serializeData(data),
        date,
        group: groupId
          ? {
              connect: { id: groupId }
            }
          : undefined,
        instrument: {
          connect: {
            id: instrumentId
          }
        },
        pending: instrument.kind === 'FILE',
        seriesInstrument: seriesInstrumentId
          ? {
              connect: {
                id: seriesInstrumentId
              }
            }
          : undefined,
        session: {
          connect: {
            id: sessionId
          }
        },
        subject: {
          connect: {
            id: subjectId
          }
        }
      }
    });
  }

  /**
   * Creates a record in a session named by the caller, once the session is one they may add a record to,
   * the subject and group they sent are its own, and they may create records in that group. `create`
   * looks the ids up unscoped, for a caller inside the API that made or read the session itself. One
   * error covers every refusal, or it would report which ids exist.
   */
  async createForCaller(data: CreateInstrumentRecordData, currentUser: RequestUser): Promise<InstrumentRecord> {
    const { ability } = currentUser;
    const session = await this.sessionsService.findRecordableById(data.sessionId, currentUser);
    if (
      session?.subjectId !== data.subjectId ||
      (data.groupId && data.groupId !== session.groupId) ||
      // The group sent, not the session's: a record sent without one is saved in none.
      !ability.can('create', forcedAppSubject('InstrumentRecord', { groupId: data.groupId ?? null }))
    ) {
      throw new NotFoundException('Failed to find a session with the given ID, subject and group');
    }
    return this.create(data, { ability });
  }

  async deleteById(id: string, { ability }: EntityOperationOptions = {}) {
    const where = { AND: [accessibleQuery(ability, 'delete', 'InstrumentRecord')], id };
    const record = await this.instrumentRecordModel.findFirst({ where });
    if (!record) {
      throw new NotFoundException(`Could not find record with ID '${id}'`);
    }
    const files = await this.prismaClient.instrumentRecordFile.findMany({ where: { recordId: record.id } });
    const [, deletedRecord] = await this.prismaClient.$transaction([
      this.prismaClient.instrumentRecordFile.deleteMany({ where: { id: { in: files.map((file) => file.id) } } }),
      this.prismaClient.instrumentRecord.delete({ where })
    ]);
    const storageFiles = files.map(({ basename, groupId, index, recordId }) => ({
      groupId,
      location: { basename, index },
      recordId
    }));
    try {
      await this.storageService.deleteObjects(storageFiles);
    } catch (error) {
      this.loggingService.error(
        new RuntimeException(
          `Failed to delete storage objects after deleting record '${id}'; orphaned objects require cleanup`,
          { cause: error, details: { files: storageFiles } }
        )
      );
    }
    return deletedRecord;
  }

  async exportRecords(
    { groupId }: { groupId?: string } = {},
    { ability }: Required<Pick<EntityOperationOptions, 'ability'>>
  ): Promise<InstrumentRecordsExport> {
    const records = await this.queryRecordsRaw(ability, groupId);

    const instrumentIds = new Set(records.map((r) => r.instrumentId));

    const instrumentsArray = await Promise.all(
      instrumentIds.values().map((id) => this.instrumentsService.findById(id) as Promise<ScalarInstrument>)
    );

    const instruments = new Map(instrumentsArray.map((instrument) => [instrument.id, instrument]));

    const seriesNames = await this.resolveSeriesNames(records, { ability });

    const numWorkers = Math.min(cpus().length, Math.ceil(records.length / 100)); // Use up to CPU count, chunk size 100
    const chunkSize = Math.ceil(records.length / numWorkers);
    const chunks = [];

    for (let i = 0; i < records.length; i += chunkSize) {
      chunks.push(records.slice(i, i + chunkSize));
    }

    const availableInstrumentArray: InitInstruments = instruments
      .values()
      .toArray()
      .map((item) => {
        return {
          edition: item.internal.edition,
          id: item.id!,
          name: item.internal.name
        };
      });

    const workerPromises = chunks.map((chunk) => {
      return new Promise<InstrumentRecordsExport>((resolve, reject) => {
        const worker = new Worker(join(import.meta.dirname, 'export-worker.js'));
        worker.postMessage({
          data: { instruments: availableInstrumentArray, seriesNames },
          type: 'INIT'
        } satisfies InitMessage);

        // The worker only ever acknowledges INIT with `{ success: true }`; a failure inside it arrives
        // as an `error` event instead, handled below.
        worker.on('message', () => {
          worker.postMessage({ data: chunk, type: 'BEGIN_CHUNK_PROCESSING' } satisfies BeginChunkProcessingMessage);
          worker.on('message', (message: WorkerMessage) => {
            if (message.success) {
              resolve(message.data);
            } else {
              reject(new Error(message.error));
            }
            void worker.terminate();
          });
        });

        worker.on('error', (error) => {
          reject(error as Error);
          void worker.terminate();
        });
      });
    });

    const results = await Promise.all(workerPromises);

    return results.flat();
  }

  async find(
    { groupId, instrumentId, kind, minDate, seriesInstrumentId, subjectId }: InstrumentRecordQueryParams,
    { ability, callerGroupIds }: EntityOperationOptions & { callerGroupIds?: string[] } = {}
  ): Promise<InstrumentRecord[]> {
    if (groupId) {
      await this.groupsService.findById(groupId);
    }
    if (instrumentId) {
      await this.instrumentsService.findById(instrumentId);
    }
    if (seriesInstrumentId) {
      // `read Instrument` carries no group condition, so the ability alone cannot tell a series
      // another group owns from one that does not exist: its id answers 200 with an empty list where
      // an unknown id answers 404, and the difference reports whether the series is real. Narrowing
      // to the caller's own groups is what collapses the two. An administrator belongs to no group
      // and reads every group's series, so they are not narrowed.
      const seriesGroupIds = ability?.can('manage', 'all') ? undefined : callerGroupIds;
      const series = await this.instrumentsService.findById(seriesInstrumentId, { ability }, seriesGroupIds);
      if (series.kind !== 'SERIES') {
        throw new UnprocessableEntityException(
          `Instrument '${seriesInstrumentId}' is not a series instrument, so it orchestrates no records`
        );
      }
    }

    const instrumentKindIds = await this.instrumentsService
      .find({ kind })
      .then((instruments) => instruments.map((instrument) => instrument.id));

    const records = await this.instrumentRecordModel.findMany({
      include: {
        instrument: false
      },
      where: {
        AND: [
          { date: { gte: minDate } },
          { groupId },
          { instrumentId },
          { instrumentId: { in: instrumentKindIds } },
          { seriesInstrumentId },
          accessibleQuery(ability, 'read', 'InstrumentRecord'),
          { subjectId },
          NOT_PENDING
        ]
      }
    });

    // The per-subject, per-instrument and per-series views render the collection method and username
    // columns, and each of their filters bounds the set enough to be worth joining. Without one, as when
    // odc-cli lists every record it can read, the join would need an `$in` as long as that whole list.
    if (!subjectId && !instrumentId && !seriesInstrumentId) {
      return records;
    }

    return this.withSessionMetadata(records, ability);
  }

  async findById(id: string, { ability }: EntityOperationOptions = {}) {
    const record = await this.instrumentRecordModel.findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'InstrumentRecord')], id }
    });
    if (!record) {
      throw new NotFoundException();
    }
    return record;
  }

  /**
   * The ability is required: the answer depends on what the caller may read, so a call without one
   * would compare against every group.
   */
  async findUploadDuplicates(
    { groupId, instrumentId, records }: $FindUploadDuplicatesData,
    { ability }: Required<EntityOperationOptions>
  ): Promise<UploadDuplicates> {
    // A read grant confined to other groups passes the route guard, which checks the subject type
    // only. An empty list would then read as "no duplicates", so say that nothing was compared.
    if (!ability.can('read', forcedAppSubject('InstrumentRecord', { groupId: groupId ?? null }))) {
      return { existingRowIndexes: null };
    }
    const instrument = await this.findUploadableInstrument(instrumentId, { ability });
    const uploadedRecords = this.parseUploadedRecords(instrument, records);

    // Only records the caller may read are compared, so the answer never reveals a record they could
    // not see by reading the group themselves. An upload without a group writes no `groupId` key at
    // all, and Prisma's `null` filter does not match an absent key.
    const storedRecords = await this.instrumentRecordModel.findMany({
      select: { data: true, date: true, subjectId: true },
      where: {
        AND: [
          accessibleQuery(ability, 'read', 'InstrumentRecord'),
          groupId ? { groupId } : { OR: [{ groupId: null }, { groupId: { isSet: false } }] }
        ],
        date: {
          in: uniqBy(
            uploadedRecords.map(({ date }) => date),
            (date) => date.getTime()
          )
        },
        instrumentId,
        subjectId: { in: Array.from(new Set(uploadedRecords.map(({ subjectId }) => subjectId))) }
      }
    });
    const storedFingerprints = new Set(storedRecords.map((record) => computeRecordFingerprint(record)));
    return {
      existingRowIndexes: uploadedRecords.flatMap((record, index) => {
        return storedFingerprints.has(computeRecordFingerprint(record)) ? [index] : [];
      })
    };
  }

  async linearModel(
    { groupId, instrumentId }: { groupId?: string; instrumentId: string },
    { ability }: EntityOperationOptions = {}
  ): Promise<LinearRegressionResults> {
    if (groupId) {
      await this.groupsService.findById(groupId);
    }
    const instrument = await this.getInstrumentById(instrumentId);

    if (instrument.kind === 'SERIES') {
      throw new UnprocessableEntityException(`Cannot create linear model for series instrument '${instrument.id}'`);
    }

    if (!instrument.measures) {
      return {};
    }

    const records = await this.instrumentRecordModel.findMany({
      where: { AND: [accessibleQuery(ability, 'read', 'InstrumentRecord'), { groupId }, { instrumentId }] }
    });

    const data: { [key: string]: [x: number[], y: number[]] } = {};
    for (const record of records) {
      const numericMeasures = pickBy(record.computedMeasures, isNumber);
      for (const measure in numericMeasures) {
        const x = record.date.getTime();
        const y = numericMeasures[measure]!;
        if (Array.isArray(data[measure])) {
          data[measure][0].push(x);
          data[measure][1].push(y);
        } else {
          data[measure] = [[x], [y]];
        }
      }
    }

    const results: LinearRegressionResults = {};
    for (const measure in data) {
      const [x, y] = data[measure]!;
      // linearRegression throws for fewer than three points
      if (x.length < 3) {
        continue;
      }
      // Fitted from the first timestamp: in epoch milliseconds, linearRegression loses the spread of
      // records collected close together to rounding, and returns NaN.
      const origin = x[0]!;
      const fit = linearRegression(new Float64Array(x.map((time) => time - origin)), new Float64Array(y));
      const model = { ...fit, intercept: fit.intercept - fit.slope * origin };
      // A fit is not finite when the values share one timestamp, or are too large to square. JSON would
      // write it as null, for which the web app refuses the whole response.
      if (Object.values(model).every(Number.isFinite)) {
        results[measure] = model;
      }
    }
    return results;
  }

  /** Throws exactly as `create` does for data the instrument's schema rejects. */
  parseData(
    instrument: {
      id: string;
      validationSchema: InstrumentValidationSchema<FormInstrument.Data> | InstrumentValidationSchema<Json>;
    },
    rawData: unknown
  ) {
    const parseResult = instrument.validationSchema.safeParse(this.parseJson(rawData));
    if (!parseResult.success) {
      throw new UnprocessableEntityException({
        error: 'Unprocessable Entity',
        issues: parseResult.error.issues,
        message: `Data received for record does not pass validation schema of instrument '${instrument.id}'`,
        statusCode: 422
      });
    }
    return parseResult.data;
  }

  /**
   * Per-instrument collection statistics for the instrument hub's listing.
   *
   * See `summarizeRecords` for why the fold happens in JS rather than in the aggregation.
   */
  async summarizeByInstrument(
    { groupId }: { groupId?: string } = {},
    { ability }: Required<Pick<EntityOperationOptions, 'ability'>>
  ): Promise<InstrumentRecordSummary[]> {
    return toInstrumentSummaries(await this.summarizeRecords('instrumentId', groupId, ability));
  }

  /**
   * Per-series collection statistics: everything a series orchestrated, across the scalar
   * instruments it composes. This is what makes a series row in the instrument hub worth opening.
   */
  async summarizeBySeries(
    { groupId }: { groupId?: string } = {},
    { ability }: Required<Pick<EntityOperationOptions, 'ability'>>
  ): Promise<InstrumentRecordSummary[]> {
    return toInstrumentSummaries(await this.summarizeRecords('seriesInstrumentId', groupId, ability));
  }

  /** Per-subject collection statistics for the subject hub's listing. */
  async summarizeBySubject(
    { groupId }: { groupId?: string } = {},
    { ability }: Required<Pick<EntityOperationOptions, 'ability'>>
  ): Promise<SubjectRecordSummary[]> {
    const summaries = await this.summarizeRecords('subjectId', groupId, ability);
    return Array.from(summaries, ([subjectId, summary]) => ({
      lastCollectedAt: summary.lastCollectedAt,
      recordCount: summary.recordCount,
      subjectId
    }));
  }

  async updateById(id: string, data: unknown[] | { [key: string]: unknown }, currentUser: RequestUser) {
    const { ability } = currentUser;
    const where = { AND: [accessibleQuery(ability, 'update', 'InstrumentRecord')], id };
    const instrumentRecord = await this.instrumentRecordModel.findFirst({ where });
    if (!instrumentRecord) {
      throw new NotFoundException(`Could not find record with ID '${id}'`);
    }

    if (Array.isArray(instrumentRecord.data) && !Array.isArray(data)) {
      throw new BadRequestException('Data must be an array when the instrument record data is an array');
    }

    // all records must be attached to scalar instruments
    const instrument = (await this.getInstrumentById(instrumentRecord.instrumentId)) as ScalarInstrument;

    const updatedData = mergeWith(
      this.parseJson(instrumentRecord.data),
      this.parseJson(data),
      // Only objects are merged. By default, arrays are merged index by index, and an object's keys are written onto a
      // stored array, date or set, which then passes validation unchanged.
      (storedValue: unknown, submittedValue: unknown) => {
        return isPlainObject(storedValue) && isPlainObject(submittedValue) ? undefined : submittedValue;
      }
    );

    const parseResult = await instrument.validationSchema.safeParseAsync(updatedData);
    if (!parseResult.success) {
      throw new BadRequestException({
        issues: parseResult.error.issues,
        message: 'Merged data does not match validation schema'
      });
    }

    const serializedData = this.serializeData(parseResult.data);
    // Named before the write: data whose changes cannot be named fails here, with nothing written
    // that the log would miss.
    const fields = changedDataFields(instrumentRecord.data, serializedData);
    const updated = await this.instrumentRecordModel.update({
      data: {
        computedMeasures: instrument.measures
          ? this.instrumentMeasuresService.computeMeasures(instrument.measures, parseResult.data as Json)
          : null,
        data: serializedData
      },
      where
    });
    await this.auditLogger.logUpdate('INSTRUMENT_RECORD', fields, {
      groupId: instrumentRecord.groupId,
      metadata: { recordId: id },
      userId: currentUser.id
    });
    return updated;
  }

  async upload(
    { groupId, instrumentId, records, username }: UploadInstrumentRecordsData,
    currentUser: RequestUser
  ): Promise<InstrumentRecord[]> {
    const { ability } = currentUser;
    if (groupId) {
      await this.groupsService.findById(groupId, { ability });
    }
    // A create rule confined to other groups passes the route guard, which checks the subject type only.
    if (!ability.can('create', forcedAppSubject('InstrumentRecord', { groupId: groupId ?? null }))) {
      throw new ForbiddenException(
        groupId
          ? 'Insufficient permissions to create instrument records for this group'
          : 'Insufficient permissions to create instrument records outside a group'
      );
    }

    const instrument = await this.findUploadableInstrument(instrumentId, { ability });

    if (username) {
      const user = await this.usersService.findByUsername(username, { ability });
      if (groupId && !user.groups.some((g) => g.id === groupId)) {
        throw new ForbiddenException(`User '${username}' is not a member of group '${groupId}'`);
      }
      if (!groupId && user.basePermissionLevel !== 'ADMIN') {
        throw new ForbiddenException(`The Non-Admin User '${username}' must be part of a group`);
      }
    }

    // Every record is validated and its measures computed before anything is written, so a malformed
    // record or a measure that throws rejects the request without leaving subjects or sessions behind.
    const recordsToCreate = this.parseUploadedRecords(instrument, records).map((record) => ({
      computedMeasures: instrument.measures
        ? this.instrumentMeasuresService.computeMeasures(instrument.measures, record.data)
        : null,
      data: this.serializeData(record.data),
      date: record.date,
      groupId,
      instrumentId,
      pending: false,
      subjectId: record.subjectId
    }));

    // One batched call rather than one session creation per record, which cost several queries each.
    // Returned in input order, so each record can be paired with its session by index.
    const sessions = await this.sessionsService.createMany(
      {
        entries: recordsToCreate.map((record) => ({
          date: record.date,
          subjectData: { id: record.subjectId }
        })),
        groupId: groupId ?? null,
        type: 'RETROSPECTIVE',
        username: username ?? undefined
      },
      { currentUser }
    );

    // Only the insert is rolled back on failure. Deleting the sessions after it has succeeded would
    // strand the records that now reference them, so the read-back below sits outside the catch.
    try {
      await this.instrumentRecordModel.createMany({
        data: recordsToCreate.map((record, index) => ({ ...record, sessionId: sessions[index]!.id }))
      });
    } catch (err) {
      await this.sessionsService.deleteByIds(sessions.map((session) => session.id));
      throw err;
    }

    // Only the rows this call wrote. Filtering by instrument alone returned every group's records
    // when `groupId` was omitted, and `accessibleQuery` cannot scope this read: a STANDARD uploader
    // holds no `read InstrumentRecord` rule, which makes `accessibleQuery` throw rather than filter.
    return this.instrumentRecordModel.findMany({
      where: {
        sessionId: { in: sessions.map((session) => session.id) }
      }
    });
  }

  private async findUploadableInstrument(instrumentId: string, options?: EntityOperationOptions) {
    const instrument = await this.instrumentsService.findById(instrumentId, options);
    if (instrument.kind === 'SERIES') {
      throw new UnprocessableEntityException(
        `Cannot create instrument record for series instrument '${instrument.id}'`
      );
    }
    // A bulk-uploaded file record could never be completed: the payload schema has nowhere to carry a
    // file, this path never attaches one, and the response ids the client would need to attach one
    // afterwards are discarded. Refuse it rather than write a record that can only ever be pending.
    if (instrument.kind === 'FILE') {
      throw new UnprocessableEntityException(
        `Cannot create instrument record for file instrument '${instrument.id}': files cannot be attached to a bulk upload`
      );
    }
    return instrument;
  }

  private getInstrumentById(instrumentId: string) {
    return this.instrumentsService
      .findById(instrumentId)
      .then((instrument) => this.instrumentsService.getInstrumentInstance(instrument));
  }

  private parseJson(data: unknown) {
    return JSON.parse(JSON.stringify(data), reviver) as unknown;
  }

  private parseUploadedRecords(
    instrument: Extract<AnyInstrument, { kind: 'FORM' | 'INTERACTIVE' }> & { id: string },
    records: UploadInstrumentRecordsData['records']
  ) {
    return records.map((record, index) => {
      const parseResult = instrument.validationSchema.safeParse(this.parseJson(record.data));
      if (!parseResult.success) {
        throw new UnprocessableEntityException({
          error: 'Unprocessable Entity',
          issues: parseResult.error.issues,
          message: `Data received for record at index ${index} does not pass validation schema of instrument '${instrument.id}'`,
          statusCode: 422
        });
      }
      return { data: parseResult.data, date: record.date, subjectId: record.subjectId };
    });
  }

  private async queryRecordsRaw(appAbility: AppAbility, groupId?: string) {
    const pipeline = [
      {
        // Join with Session collection
        $lookup: {
          as: 'session',
          foreignField: '_id',
          from: 'SessionModel',
          localField: 'sessionId' // Ensure this matches your @map or field name in Prisma
        }
      },
      { $unwind: { path: '$session', preserveNullAndEmptyArrays: true } },
      {
        // session.userId is an ObjectId reference to UserModel, but a small number of legacy
        // sessions have it stored as a plain string; $convert normalizes both to a real ObjectId
        // (or null, if the session has no user) so the following $lookup can match on it.
        $addFields: {
          'session.userObjectId': {
            $convert: { input: '$session.userId', onError: null, onNull: null, to: 'objectId' }
          }
        }
      },
      {
        // Join with User collection, to resolve the username of whoever ran the session
        $lookup: {
          as: 'sessionUser',
          foreignField: '_id',
          from: 'UserModel',
          localField: 'session.userObjectId'
        }
      },
      { $unwind: { path: '$sessionUser', preserveNullAndEmptyArrays: true } },
      {
        // Join with Subject collection
        $lookup: {
          as: 'subject',
          foreignField: '_id',
          from: 'SubjectModel',
          localField: 'subjectId'
        }
      },
      { $unwind: { path: '$subject', preserveNullAndEmptyArrays: true } },
      {
        $match: {
          $expr: groupId
            ? {
                $eq: ['$groupId', { $toObjectId: groupId }]
              }
            : {}
        }
      },
      {
        $project: {
          computedMeasures: 1,
          date: { $dateToString: { date: '$date' } },
          // `$ifNull` for the same reason as in `summarizeRecords`: `$toString` of a missing field is
          // itself missing, so a record belonging to no group would drop `groupId` from the row
          // entirely and arrive as undefined behind a type that says it is a string.
          groupId: { $toString: { $ifNull: ['$groupId', null] } },
          id: {
            $toString: '$_id'
          },
          instrumentId: 1,
          seriesInstrumentId: { $ifNull: ['$seriesInstrumentId', null] },
          session: {
            date: { $dateToString: { date: '$session.date' } },
            id: {
              $toString: '$session._id'
            },
            type: '$session.type',
            user: { username: '$sessionUser.username' }
          },
          // sessionId: 1,
          subject: {
            age: {
              $dateDiff: {
                endDate: '$$NOW',
                startDate: '$subject.dateOfBirth',
                unit: 'year'
              }
            },
            dateOfBirth: '$subject.dateOfBirth',
            groupIds: '$subject.groupIds', // TBD make sure groupIds is string array
            id: {
              $toString: '$subject._id'
            },
            sex: '$subject.sex'
          }
        }
      }
    ];

    const records = (await this.instrumentRecordModel.aggregateRaw({ pipeline })) as unknown as RecordType[];

    /**
     * We need to create a shallow copy of all records here, as the aggregateRaw method returns objects
     * with the Symbol(nodejs.util.inspect.custom) property defined, which is not serializable.
     */

    // Raw rows carry no model name, so CASL would resolve them as `Object` and match only `manage all`
    return records
      .filter((record) => appAbility.can('read', forcedAppSubject('InstrumentRecord', { groupId: record.groupId })))
      .map((record) => ({ ...record }));
  }

  /**
   * Map every series instrument referenced by these records to its title.
   *
   * A series instrument has no `internal.name`, so unlike the scalar instruments beside it in the
   * export there is no language-independent identifier to use — the title is translated here, to
   * `en`, because a background worker has no request language. The stable identifier an analysis
   * should key on is the accompanying `seriesId`.
   */
  private async resolveSeriesNames(
    records: RecordType[],
    { ability }: EntityOperationOptions = {}
  ): Promise<{ [id: string]: string }> {
    const seriesIds = new Set(
      records.flatMap((record) => (record.seriesInstrumentId ? [record.seriesInstrumentId] : []))
    );
    const entries = await Promise.all(
      seriesIds.values().map(async (id) => {
        const instrument = await this.instrumentsService.findById(id, { ability });
        return [id, translateInstrument(instrument, 'en').details.title] as const;
      })
    );
    return Object.fromEntries(entries);
  }

  private serializeData(data: unknown) {
    return JSON.parse(JSON.stringify(data, replacer)) as unknown;
  }

  /**
   * Record counts, distinct subjects and the latest collection date, keyed by `by`.
   *
   * Aggregation groups by group, key and subject rather than by the key alone, and the final fold
   * happens here in JS, for two reasons: the per-row `groupId` is what the ability check needs, and
   * unioning subject ids across groups is what makes a distinct subject count exact for an unscoped
   * caller instead of a sum that counts a shared subject twice. The grouped set is bounded by
   * subjects × keys, not by records.
   */
  private async summarizeRecords(
    by: 'instrumentId' | 'seriesInstrumentId' | 'subjectId',
    groupId: string | undefined,
    ability: AppAbility
  ): Promise<RecordSummaryFold> {
    if (groupId) {
      await this.groupsService.findById(groupId);
    }

    const pipeline = [
      {
        $match: {
          // records created before the file instrument feature do not have the field at all
          $or: [{ pending: { $exists: false } }, { pending: null }, { pending: false }],
          ...(groupId ? { $expr: { $eq: ['$groupId', { $toObjectId: groupId }] } } : {})
        }
      },
      {
        // `$ifNull` is load-bearing, not defensive. A grouping expression that resolves to nothing —
        // `seriesInstrumentId` on a record collected outside any series, `groupId` on one belonging
        // to no group — is omitted from `_id` entirely rather than stored as null, and `$project`
        // then omits the field from the row too. Normalising here is what lets every consumer below
        // treat the shape as fixed instead of remembering that a key can simply be missing.
        $group: {
          _id: {
            groupId: { $ifNull: ['$groupId', null] },
            key: { $ifNull: [`$${by}`, null] },
            subjectId: { $ifNull: ['$subjectId', null] }
          },
          lastCollectedAt: { $max: '$date' },
          recordCount: { $sum: 1 }
        }
      },
      {
        $project: {
          _id: 0,
          groupId: { $toString: '$_id.groupId' },
          key: '$_id.key',
          lastCollectedAt: { $dateToString: { date: '$lastCollectedAt' } },
          recordCount: 1,
          subjectId: '$_id.subjectId'
        }
      }
    ];

    /**
     * Every field is present because the pipeline normalises each grouping key with `$ifNull`; the
     * nullable ones are genuinely null rather than absent. Keep that guarantee if the pipeline
     * changes, or the optionality has to come back here and at every use below.
     */
    const rows = (await this.instrumentRecordModel.aggregateRaw({ pipeline })) as unknown as {
      groupId: null | string;
      key: null | string;
      lastCollectedAt: null | string;
      recordCount: number;
      subjectId: null | string;
    }[];

    const summaries: RecordSummaryFold = new Map();
    for (const row of rows) {
      // Raw rows carry no model name, so CASL would resolve them as `Object` and match only `manage all`
      if (!ability.can('read', forcedAppSubject('InstrumentRecord', { groupId: row.groupId }))) {
        continue;
      }
      // Grouping by series buckets every record collected outside one under a null key. Those are
      // not a series and have no row to belong to.
      if (row.key === null) {
        continue;
      }
      let summary = summaries.get(row.key);
      if (!summary) {
        summary = { lastCollectedAt: null, recordCount: 0, subjectIds: new Set() };
        summaries.set(row.key, summary);
      }
      summary.recordCount += row.recordCount;
      if (row.subjectId !== null) {
        summary.subjectIds.add(row.subjectId);
      }
      const lastCollectedAt = row.lastCollectedAt ? new Date(row.lastCollectedAt) : null;
      if (lastCollectedAt && (!summary.lastCollectedAt || lastCollectedAt > summary.lastCollectedAt)) {
        summary.lastCollectedAt = lastCollectedAt;
      }
    }
    return summaries;
  }

  /**
   * Label each record with its session's data collection method and the user who conducted it, so
   * clients can show those columns without fetching every session in the group.
   *
   * Deliberately a second scoped query rather than an `include` on the relation: `session` is
   * declared required, so Prisma aborts the whole query with "Inconsistent query result" if any one
   * record's session has since been deleted. Looking the sessions up by id degrades to a missing
   * type and username for that record instead of a failed request.
   */
  private async withSessionMetadata(
    records: PrismaInstrumentRecord[],
    ability?: AppAbility
  ): Promise<InstrumentRecord[]> {
    if (records.length === 0) {
      return [];
    }
    const sessions = await this.sessionModel.findMany({
      select: { id: true, type: true, user: { select: { username: true } } },
      where: {
        AND: [
          // Depends on the caller holding some `read Session` rule: given none at all, this throws a
          // CASL ForbiddenError instead of returning a restrictive filter, and the request 500s. Every
          // base permission level grants one, pinned by a test in auth/__tests__/ability.factory.test.ts.
          accessibleQuery(ability, 'read', 'Session'),
          { id: { in: Array.from(new Set(records.map((record) => record.sessionId))) } }
        ]
      }
    });
    const sessionById = new Map(sessions.map((session) => [session.id, session]));
    return records.map((record) => {
      const session = sessionById.get(record.sessionId);
      return {
        ...record,
        session: { type: session?.type ?? null, user: { username: session?.user?.username ?? null } }
      };
    });
  }
}
