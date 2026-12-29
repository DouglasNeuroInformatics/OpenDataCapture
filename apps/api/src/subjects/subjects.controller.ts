import { $BooleanLike } from '@douglasneuroinformatics/libjs';
import { ApiOperation, CurrentUser, ParseSchemaPipe, ValidObjectIdPipe } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { Body, Controller, Delete, Get, Param, Put, Query } from '@nestjs/common';
import { $UpdateSubjectIdentificationSettingsData } from '@opendatacapture/schemas/subject-identification';
import type {
  SavedSubjectNamesSummary,
  SubjectIdentificationCounts,
  SubjectIdentificationSettings
} from '@opendatacapture/schemas/subject-identification';
import z from 'zod/v4';

import { AuditLogger } from '@/audit/audit.logger';
import type { AppAbility } from '@/auth/auth.types';
import { ADMIN_ONLY, RouteAccess } from '@/core/decorators/route-access.decorator';
import { OptionalObjectIdPipe } from '@/core/pipes/optional-object-id.pipe';

import { SubjectIdentificationService } from './subject-identification.service';
import { SubjectNamesService } from './subject-names.service';
import { SubjectsService } from './subjects.service';

@Controller('subjects')
export class SubjectsController {
  constructor(
    private readonly subjectIdentificationService: SubjectIdentificationService,
    private readonly subjectNamesService: SubjectNamesService,
    private readonly subjectsService: SubjectsService,
    private readonly auditLogger: AuditLogger
  ) {}

  @ApiOperation({
    description: 'How many subjects each identification method identifies, read from the shape of their ids.',
    summary: 'Count Subjects by Identification Method'
  })
  @Get('identification/counts')
  @RouteAccess(ADMIN_ONLY)
  countByIdentificationMethod(): Promise<SubjectIdentificationCounts> {
    return this.subjectsService.countByIdentificationMethod();
  }

  @ApiOperation({ summary: 'Delete Subject' })
  @Delete(':id')
  @RouteAccess({ action: 'delete', subject: 'Subject' })
  async deleteById(
    @Param('id', new ParseSchemaPipe({ schema: z.string().transform((value) => decodeURIComponent(value)) }))
    id: string,
    @Query('force', new ParseSchemaPipe({ isOptional: true, schema: $BooleanLike })) force: boolean | undefined,
    @CurrentUser() currentUser: RequestUser
  ) {
    const { deletedRecordCount } = await this.subjectsService.deleteById(id, { ability: currentUser.ability, force });
    // A subject can belong to several groups and the route names none, so the entry names no group.
    await this.auditLogger.log('DELETE', 'SUBJECT', {
      groupId: null,
      metadata: { force: String(force === true), recordCount: String(deletedRecordCount), subjectId: id },
      userId: currentUser.id
    });
    return { success: true };
  }

  @ApiOperation({ summary: 'Get All Subjects' })
  @Get()
  @RouteAccess({ action: 'read', subject: 'Subject' })
  find(
    @CurrentUser('ability') ability: AppAbility,
    @Query('groupId', OptionalObjectIdPipe) groupId?: string,
    @Query('hasRecord', new ParseSchemaPipe({ isOptional: true, schema: $BooleanLike })) hasRecord?: boolean
  ) {
    return this.subjectsService.find({ groupId, hasRecord }, { ability });
  }

  @ApiOperation({ summary: 'Get Subject' })
  @Get(':id')
  @RouteAccess({ action: 'read', subject: 'Subject' })
  findById(@Param('id') id: string, @CurrentUser('ability') ability: AppAbility) {
    return this.subjectsService.findById(id, { ability });
  }

  @ApiOperation({ summary: 'Get the Custom IDs of a Group’s Subjects' })
  @Get('groups/:groupId/custom-ids')
  @RouteAccess({ action: 'read', subject: 'Subject' })
  findCustomIds(@Param('groupId', ValidObjectIdPipe) groupId: string, @CurrentUser('ability') ability: AppAbility) {
    return this.subjectsService.findCustomIds(groupId, { ability });
  }

  @ApiOperation({ summary: 'Get the Custom IDs Scoped to the Default Group' })
  @Get('default-group/custom-ids')
  @RouteAccess({ action: 'read', subject: 'Subject' })
  findDefaultGroupCustomIds(@CurrentUser('ability') ability: AppAbility) {
    return this.subjectsService.findDefaultGroupCustomIds({ ability });
  }

  @ApiOperation({
    description:
      'Every user who can read subjects can read the settings, salt included: the browser derives a custom-fields id itself, so the values typed never reach the server.',
    summary: 'Get Subject Identification Settings'
  })
  @Get('identification/settings')
  @RouteAccess({ action: 'read', subject: 'Subject' })
  getIdentificationSettings(): Promise<SubjectIdentificationSettings> {
    return this.subjectIdentificationService.getSettings();
  }

  @ApiOperation({
    description: 'How many subjects have a first or last name saved, whichever method identifies them.',
    summary: 'Count Subjects with a Saved Name'
  })
  @Get('identification/saved-names')
  @RouteAccess(ADMIN_ONLY)
  async getSavedNamesSummary(): Promise<SavedSubjectNamesSummary> {
    return { subjectCount: await this.subjectNamesService.countSubjectsWithName() };
  }

  @ApiOperation({
    description:
      'Setting `isNameSavingEnabled` to false deletes data: the first and last names of every subject in every group are permanently deleted in the same request, without confirmation. Setting it back to true does not restore them. Leave it out to keep the stored setting. With `expectedSavedNameCount`, the request is refused with status 412, and changes nothing, when a different number of subjects have a name saved, unless none has.',
    summary: 'Update Subject Identification Settings'
  })
  @Put('identification/settings')
  @RouteAccess(ADMIN_ONLY)
  updateIdentificationSettings(
    @Body() data: $UpdateSubjectIdentificationSettingsData,
    @CurrentUser() currentUser: RequestUser
  ): Promise<SubjectIdentificationSettings> {
    return this.subjectIdentificationService.updateSettings(data, currentUser);
  }
}
