/* eslint-disable perfectionist/sort-classes -- the single-segment @Get('linear-model') must stay above @Get(':id'), which alphabetical order would put below it, where :id would match it first */

import { ApiOperation, CurrentUser, ParseSchemaPipe, ValidObjectIdPipe } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseInterceptors
} from '@nestjs/common';
import type { InstrumentKind } from '@opendatacapture/runtime-core';
import { $DateLike } from '@opendatacapture/schemas/core';
import {
  $CreateInstrumentRecordData,
  $FindUploadDuplicatesData,
  $UpdateInstrumentRecordData,
  $UploadInstrumentRecordsData
} from '@opendatacapture/schemas/instrument-records';

import { AuditLogger } from '@/audit/audit.logger';
import type { AppAbility } from '@/auth/auth.types';
import { RouteAccess } from '@/core/decorators/route-access.decorator';
import { MsgpackInterceptor } from '@/core/interceptors/msgpack.interceptor';
import { OptionalObjectIdPipe } from '@/core/pipes/optional-object-id.pipe';

import { InstrumentRecordsService } from './instrument-records.service';

@Controller('instrument-records')
export class InstrumentRecordsController {
  constructor(
    private readonly instrumentRecordsService: InstrumentRecordsService,
    private readonly auditLogger: AuditLogger
  ) {}

  @ApiOperation({ summary: 'Create Instrument Record' })
  @Post()
  @RouteAccess({ action: 'create', subject: 'InstrumentRecord' })
  create(@Body() data: $CreateInstrumentRecordData, @CurrentUser('ability') ability: AppAbility) {
    return this.instrumentRecordsService.create(data, { ability });
  }

  @ApiOperation({ summary: 'Upload Multiple Instrument Records' })
  @Post('upload')
  @RouteAccess({ action: 'create', subject: 'InstrumentRecord' })
  upload(@Body() data: $UploadInstrumentRecordsData, @CurrentUser('ability') ability: AppAbility) {
    return this.instrumentRecordsService.upload(data, { ability });
  }

  @ApiOperation({
    description:
      "Validates the rows of an upload as the upload would, then lists the rows that match a record already in the upload's group (same subject, date and data). When the caller cannot read that group's records, existingRowIndexes is null: nothing was compared. Nothing is written.",
    summary: 'Find Upload Rows That Already Exist'
  })
  @HttpCode(HttpStatus.OK)
  @Post('upload/duplicates')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  findUploadDuplicates(@Body() data: $FindUploadDuplicatesData, @CurrentUser('ability') ability: AppAbility) {
    return this.instrumentRecordsService.findUploadDuplicates(data, { ability });
  }

  @ApiOperation({ summary: 'Get Records for Instrument ' })
  @Get()
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  find(
    @CurrentUser('ability') ability: AppAbility,
    @CurrentUser('groups') groups: { id: string }[],
    @Query('kind') kind?: InstrumentKind,
    @Query(
      'minDate',
      new ParseSchemaPipe({
        isOptional: true,
        schema: $DateLike
      })
    )
    minDate?: Date,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string,
    @Query('instrumentId') instrumentId?: string,
    @Query('seriesInstrumentId') seriesInstrumentId?: string,
    @Query('subjectId') subjectId?: string
  ) {
    return this.instrumentRecordsService.find(
      { groupId, instrumentId, kind, minDate, seriesInstrumentId, subjectId },
      { ability, callerGroupIds: groups.map(({ id }) => id) }
    );
  }

  @ApiOperation({ summary: 'Delete Record' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RouteAccess({ action: 'delete', subject: 'InstrumentRecord' })
  async deleteById(@Param('id', ValidObjectIdPipe) id: string, @CurrentUser() currentUser: RequestUser) {
    const record = await this.instrumentRecordsService.deleteById(id, { ability: currentUser.ability });
    // Logged here rather than in the service, which the gateway synchronizer also calls to roll back.
    await this.auditLogger.log('DELETE', 'INSTRUMENT_RECORD', {
      groupId: record.groupId,
      metadata: { instrumentId: record.instrumentId, recordId: id, subjectId: record.subjectId },
      userId: currentUser.id
    });
  }

  @ApiOperation({ summary: 'Export Records' })
  @Get('export')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  @UseInterceptors(MsgpackInterceptor)
  exportRecords(@CurrentUser('ability') ability: AppAbility, @Query('groupId', OptionalObjectIdPipe) groupId?: string) {
    return this.instrumentRecordsService.exportRecords({ groupId }, { ability });
  }

  @ApiOperation({ description: 'Compute a Linear Model', summary: 'Linear Model' })
  @Get('linear-model')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  linearModel(
    @CurrentUser('ability') ability: AppAbility,
    @Query('instrumentId') instrumentId: string,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string
  ): Promise<{ [key: string]: { intercept: number; slope: number; stdErr: number } }> {
    return this.instrumentRecordsService.linearModel({ groupId, instrumentId }, { ability });
  }

  @ApiOperation({ description: 'Per-instrument record and subject counts', summary: 'Summarize Records By Instrument' })
  @Get('summary/by-instrument')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  summarizeByInstrument(
    @CurrentUser('ability') ability: AppAbility,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string
  ) {
    return this.instrumentRecordsService.summarizeByInstrument({ groupId }, { ability });
  }

  @ApiOperation({ description: 'Per-series record counts', summary: 'Summarize Records By Series' })
  @Get('summary/by-series')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  summarizeBySeries(
    @CurrentUser('ability') ability: AppAbility,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string
  ) {
    return this.instrumentRecordsService.summarizeBySeries({ groupId }, { ability });
  }

  @ApiOperation({ description: 'Per-subject record counts', summary: 'Summarize Records By Subject' })
  @Get('summary/by-subject')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  summarizeBySubject(
    @CurrentUser('ability') ability: AppAbility,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string
  ) {
    return this.instrumentRecordsService.summarizeBySubject({ groupId }, { ability });
  }

  @ApiOperation({
    description:
      'Merge a partial update into the data of a record. Nested objects are merged, and an array field is replaced by the array sent for it. If the data is itself an array, the array sent is merged into it by position, and entries it does not reach are kept. A date or set must be sent in the form a record returns it, such as `{ "__deserializedType": "Date", "__isSerializedType": true, "value": "2026-01-01T00:00:00.000Z" }`',
    summary: 'Update Instrument Record'
  })
  @Patch(':id')
  @RouteAccess({ action: 'update', subject: 'InstrumentRecord' })
  updateById(
    @Param('id', ValidObjectIdPipe) id: string,
    @Body() { data }: $UpdateInstrumentRecordData,
    @CurrentUser() currentUser: RequestUser
  ) {
    return this.instrumentRecordsService.updateById(id, data, currentUser);
  }

  @ApiOperation({ summary: 'Get Instrument Record' })
  @Get(':id')
  @RouteAccess({ action: 'read', subject: 'InstrumentRecord' })
  findById(@Param('id', ValidObjectIdPipe) id: string, @CurrentUser('ability') ability: AppAbility) {
    return this.instrumentRecordsService.findById(id, { ability });
  }
}
