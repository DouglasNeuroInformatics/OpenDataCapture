import type { ParseSchemaPipe, RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { createAppAbility } from '@/auth/ability.utils';

import { InstrumentRecordsController } from '../instrument-records.controller';
import { InstrumentRecordsService } from '../instrument-records.service';

const ability = createAppAbility([{ action: 'manage', subject: 'all' }]);

const currentUser = { ability, id: 'user-1' } as RequestUser;

const deletedRecord = { groupId: 'group-1', id: 'record-1', instrumentId: 'instrument-1', subjectId: 'subject-1' };

/** The pipe the `find` handler applies to its `minDate` query parameter. */
function getMinDatePipe(): ParseSchemaPipe<Date> {
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, InstrumentRecordsController, 'find') as {
    [key: string]: { data?: string; pipes: ParseSchemaPipe<Date>[] };
  };
  return Object.values(args).find(({ data }) => data === 'minDate')!.pipes[0]!;
}

describe('InstrumentRecordsController', () => {
  let instrumentRecordsController: InstrumentRecordsController;
  let instrumentRecordsService: MockedInstance<InstrumentRecordsService>;
  let auditLogger: MockedInstance<AuditLogger>;
  let moduleRef: TestingModule;

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      controllers: [InstrumentRecordsController],
      providers: [MockFactory.createForService(InstrumentRecordsService), MockFactory.createForService(AuditLogger)]
    }).compile();
    instrumentRecordsController = moduleRef.get(InstrumentRecordsController);
    instrumentRecordsService = moduleRef.get(InstrumentRecordsService);
    auditLogger = moduleRef.get(AuditLogger);
  });

  it('should create the record for the caller, so the session, subject and group they name are checked', async () => {
    const data = {
      data: { score: 1 },
      date: new Date(),
      groupId: 'group-1',
      instrumentId: 'instrument-1',
      sessionId: 'session-1',
      subjectId: 'subject-1'
    };
    await instrumentRecordsController.create(data, currentUser);
    expect(instrumentRecordsService.createForCaller).toHaveBeenCalledWith(data, currentUser);
  });

  it('should upload the records for the caller, so the group, user and subjects are checked against what they may reach', async () => {
    const data = { groupId: 'group-1', instrumentId: 'instrument-1', records: [] };
    await instrumentRecordsController.upload(data, currentUser);
    expect(instrumentRecordsService.upload).toHaveBeenCalledWith(data, currentUser);
  });

  it('should find the duplicate rows of an upload scoped to the caller ability', async () => {
    const data = { groupId: 'group-1', instrumentId: 'instrument-1', records: [] };
    await instrumentRecordsController.findUploadDuplicates(data, ability);
    expect(instrumentRecordsService.findUploadDuplicates).toHaveBeenCalledWith(data, { ability });
  });

  // The caller's groups are forwarded alongside the ability because a series lookup cannot be
  // confined by `read Instrument`, which carries no group condition.
  it('should pass every query filter to find, scoped to the caller ability and their groups', async () => {
    const minDate = new Date('2025-01-01');
    await instrumentRecordsController.find(
      ability,
      [{ id: 'group-1' }, { id: 'group-2' }],
      'FORM',
      minDate,
      'group-1',
      'instrument-1',
      'series-1',
      'subject-1'
    );
    expect(instrumentRecordsService.find).toHaveBeenCalledWith(
      {
        groupId: 'group-1',
        instrumentId: 'instrument-1',
        kind: 'FORM',
        minDate,
        seriesInstrumentId: 'series-1',
        subjectId: 'subject-1'
      },
      { ability, callerGroupIds: ['group-1', 'group-2'] }
    );
  });

  it('should read minDate from the ISO 8601 date-time the client serializes', async () => {
    await expect(getMinDatePipe().transform('2025-01-01T00:00:00.000Z')).resolves.toEqual(
      new Date('2025-01-01T00:00:00.000Z')
    );
  });

  it('should leave minDate undefined when the query omits it, so no records are excluded', async () => {
    await expect(getMinDatePipe().transform(undefined)).resolves.toBeUndefined();
  });

  it.each(['', '2025-01-01', 'yesterday'])(
    'should reject %j as minDate, rather than filter on some other moment',
    async (minDate) => {
      await expect(getMinDatePipe().transform(minDate)).rejects.toBeInstanceOf(BadRequestException);
    }
  );

  it('should delete the record scoped to the caller ability and return no content', async () => {
    instrumentRecordsService.deleteById.mockResolvedValueOnce(deletedRecord);
    await expect(instrumentRecordsController.deleteById('record-1', currentUser)).resolves.toBeUndefined();
    expect(instrumentRecordsService.deleteById).toHaveBeenCalledWith('record-1', { ability });
  });

  it('should record who deleted the record, in its group, naming what it held data on', async () => {
    instrumentRecordsService.deleteById.mockResolvedValueOnce(deletedRecord);
    await instrumentRecordsController.deleteById('record-1', currentUser);
    expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('DELETE', 'INSTRUMENT_RECORD', {
      groupId: 'group-1',
      metadata: { instrumentId: 'instrument-1', recordId: 'record-1', subjectId: 'subject-1' },
      userId: currentUser.id
    });
  });

  it('should record no delete that the service refused', async () => {
    instrumentRecordsService.deleteById.mockRejectedValueOnce(new NotFoundException());
    await expect(instrumentRecordsController.deleteById('record-1', currentUser)).rejects.toThrow(NotFoundException);
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('should export the records of the requested group, scoped to the caller ability', async () => {
    await instrumentRecordsController.exportRecords(ability, 'group-1');
    expect(instrumentRecordsService.exportRecords).toHaveBeenCalledWith({ groupId: 'group-1' }, { ability });
  });

  it('should return the linear model computed for the instrument and group', async () => {
    const model = { score: { intercept: 1, slope: 2, stdErr: 0.5 } };
    instrumentRecordsService.linearModel.mockResolvedValueOnce(model);
    await expect(instrumentRecordsController.linearModel(ability, 'instrument-1', 'group-1')).resolves.toBe(model);
    expect(instrumentRecordsService.linearModel).toHaveBeenCalledWith(
      { groupId: 'group-1', instrumentId: 'instrument-1' },
      { ability }
    );
  });

  // `linearModel` is declared below `findById`, whose `:id` would capture the path if order decided.
  it('should reach the linear model by its path, since Fastify matches a fixed route before a parameter', async () => {
    const model = { score: { intercept: 1, slope: 2, stdErr: 0.5 } };
    instrumentRecordsService.linearModel.mockResolvedValueOnce(model);
    const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app
      .getHttpAdapter()
      .getInstance()
      .addHook('onRequest', (request, _reply, done) => {
        request.user = currentUser;
        done();
      });
    try {
      await app.init();
      const response = await app.inject({
        method: 'GET',
        url: '/instrument-records/linear-model?instrumentId=instrument-1'
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(model);
    } finally {
      await app.close();
    }
  });

  it('should summarize the records of the requested group, scoped to the caller ability', async () => {
    const summary = [{ lastCollectedAt: new Date('2025-01-01'), recordCount: 2, subjectId: 'subject-1' }];
    instrumentRecordsService.summarizeBySubject.mockResolvedValueOnce(summary);
    await expect(instrumentRecordsController.summarizeBySubject(ability, 'group-1')).resolves.toBe(summary);
    expect(instrumentRecordsService.summarizeBySubject).toHaveBeenCalledWith({ groupId: 'group-1' }, { ability });
  });

  it('should summarize the records per instrument, scoped to the caller ability', async () => {
    const summary = [{ instrumentId: 'instrument-1', lastCollectedAt: null, recordCount: 2, subjectCount: 1 }];
    instrumentRecordsService.summarizeByInstrument.mockResolvedValueOnce(summary);
    await expect(instrumentRecordsController.summarizeByInstrument(ability, 'group-1')).resolves.toBe(summary);
    expect(instrumentRecordsService.summarizeByInstrument).toHaveBeenCalledWith({ groupId: 'group-1' }, { ability });
  });

  // A series owns no records under its own id, so its totals come from a separate aggregation.
  it('should summarize the records per series, scoped to the caller ability', async () => {
    const summary = [{ instrumentId: 'series-1', lastCollectedAt: null, recordCount: 4, subjectCount: 2 }];
    instrumentRecordsService.summarizeBySeries.mockResolvedValueOnce(summary);
    await expect(instrumentRecordsController.summarizeBySeries(ability, 'group-1')).resolves.toBe(summary);
    expect(instrumentRecordsService.summarizeBySeries).toHaveBeenCalledWith({ groupId: 'group-1' }, { ability });
  });

  it('should update the record with the unwrapped data, as the current user so the change is scoped and recorded', async () => {
    await instrumentRecordsController.updateById('record-1', { data: { score: 2 } }, currentUser);
    expect(instrumentRecordsService.updateById).toHaveBeenCalledWith('record-1', { score: 2 }, currentUser);
  });

  it('should find the record scoped to the caller ability', async () => {
    await instrumentRecordsController.findById('record-1', ability);
    expect(instrumentRecordsService.findById).toHaveBeenCalledWith('record-1', { ability });
  });
});
