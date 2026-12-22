import { randomUUID } from 'node:crypto';

import { InjectModel, InjectPrismaClient } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import { $CreateGroupData, $UpdateGroupData } from '@opendatacapture/schemas/group';
import type { GroupEmailTemplate } from '@opendatacapture/schemas/group';
import { encodeScopedSubjectId } from '@opendatacapture/subject-utils';
import { Prisma } from '@prisma/client';

import { AuditLogger } from '@/audit/audit.logger';
import { changedRowFields } from '@/audit/audit.utils';
import { accessibleQuery } from '@/auth/ability.utils';
import type { RuntimePrismaClient } from '@/core/prisma';
import { retryOnWriteConflict } from '@/core/transactions';
import type { EntityOperationOptions } from '@/core/types';
import { InstrumentsService } from '@/instruments/instruments.service';

@Injectable()
export class GroupsService {
  constructor(
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
    @InjectModel('Group') private readonly groupModel: Model<'Group'>,
    @InjectModel('Instrument') private readonly instrumentModel: Model<'Instrument'>,
    private readonly auditLogger: AuditLogger,
    private readonly instrumentsService: InstrumentsService
  ) {}

  async archiveById(id: string, currentUser: RequestUser) {
    return this.updateArchivedAt(id, true, currentUser);
  }

  async create({ name, settings, type, ...data }: $CreateGroupData) {
    // Connect only instruments that did not come from an instrument repository. Repo-sourced
    // instruments are opt-in: a group manager must select them manually after a repo is assigned.
    //
    // Both fields need the `isSet` fallback: `InstrumentsService.create` writes neither, so on an
    // instrument that was never imported from a repository the key is absent rather than null, and
    // Prisma's `null` filter does not match an absent key.
    const nonRepoInstruments = await this.instrumentModel.findMany({
      where: {
        AND: [
          { OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }] },
          { OR: [{ sourceRepoId: null }, { sourceRepoId: { isSet: false } }] }
        ]
      }
    });
    const subjectIdScope = encodeScopedSubjectId('', { groupName: name });
    return retryOnWriteConflict(() => {
      return this.prismaClient.$transaction(async (transaction) => {
        // MongoDB aborts a transaction for a document another one wrote, not for one it only read. So
        // every create writes the setup document, a new value each time since rewriting the stored one
        // is no write, and two at once cannot both miss the name of the other.
        await transaction.setupState.updateMany({ data: { latestGroupCreateId: randomUUID() } });
        // Two groups whose names scope custom subject ids alike would share a subject for each id used
        // in both, merging two people's records. Ids entered with no group are scoped to the default name.
        const groups = await transaction.group.findMany({ select: { name: true } });
        const conflictingName = [DEFAULT_GROUP_NAME, ...groups.map((group) => group.name)].find((groupName) => {
          return encodeScopedSubjectId('', { groupName }) === subjectIdScope;
        });
        if (conflictingName) {
          throw new ConflictException(
            `The group name '${conflictingName}' is already in use! A space and an underscore count as the same character.`
          );
        }
        return transaction.group.create({
          data: {
            accessibleInstruments: {
              connect: nonRepoInstruments.map(({ id }) => ({ id }))
            },
            name,
            settings: {
              defaultIdentificationMethod: type === 'CLINICAL' ? 'PERSONAL_INFO' : 'CUSTOM_ID',
              ...settings
            },
            type,
            ...data
          }
        });
      });
    });
  }

  async findAll({ ability }: EntityOperationOptions = {}) {
    return this.groupModel.findMany({
      where: accessibleQuery(ability, 'read', 'Group')
    });
  }

  async findById(id: string, { ability }: EntityOperationOptions = {}) {
    const group = await this.groupModel.findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'Group')], id }
    });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${id}`);
    }
    return group;
  }

  async unarchiveById(id: string, currentUser: RequestUser) {
    return this.updateArchivedAt(id, false, currentUser);
  }

  async updateById(
    id: string,
    {
      accessibleInstrumentIds,
      emailTemplates,
      expectedUpdatedAt,
      instrumentRepoIds,
      settings,
      ...data
    }: $UpdateGroupData,
    currentUser: RequestUser
  ) {
    const { ability } = currentUser;
    const where: Prisma.GroupWhereInput = { AND: [accessibleQuery(ability, 'update', 'Group')], id };
    const group = await this.groupModel.findFirst({ where });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${id}`);
    }
    if (expectedUpdatedAt && group.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new ConflictException(`Group with ID '${id}' has been modified since it was loaded`);
    }
    // The check above is only a fast, friendly rejection — it is a separate read, so two writers
    // can both pass it. `expectedUpdatedAt` therefore also goes in the update's own `where`, which
    // is what actually makes the write conditional.
    const revisionGuard: { updatedAt?: Date } = expectedUpdatedAt ? { updatedAt: expectedUpdatedAt } : {};
    // Only guard against a genuine rename collision: check the requested name (not the current one,
    // which would always match this same group) and skip the check when the name is unchanged.
    const exists =
      typeof data.name === 'string' && data.name !== group.name && (await this.groupModel.exists({ name: data.name }));
    if (exists) {
      throw new ConflictException(`Group with name '${data.name}' already exists!`);
    }
    this.validateEmailTemplates(emailTemplates, data.activeAssignmentEmailTemplateId, group);

    // Guard against stale client state: an instrument may have been deleted since the client loaded the
    // group (the deleted id can linger in the client's accessible list). Connecting a non-existent
    // instrument makes Prisma fail the relation update, so restrict the set to ids that still exist.
    let validInstrumentIds: string[] | undefined;
    if (accessibleInstrumentIds) {
      const existingInstruments = await this.instrumentModel.findMany({
        select: { id: true },
        where: {
          id: { in: accessibleInstrumentIds },
          OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }, { seriesGroupId: id }]
        }
      });
      validInstrumentIds = existingInstruments.map(({ id }) => id);
    }
    await this.validateSessionInstrument(
      {
        accessibleInstrumentIds: validInstrumentIds ?? group.accessibleInstrumentIds,
        groupId: id,
        sessionInstrumentId: settings?.sessionInstrumentId,
        storedSessionInstrumentId: group.settings.sessionInstrumentId
      },
      { ability }
    );

    const updated = await this.groupModel
      .update({
        data: {
          accessibleInstruments: validInstrumentIds
            ? {
                set: validInstrumentIds.map((id) => ({ id }))
              }
            : undefined,
          // Composite list fields must be replaced via `set` in the MongoDB connector.
          emailTemplates: emailTemplates ? { set: emailTemplates } : undefined,
          instrumentRepos: instrumentRepoIds
            ? {
                set: instrumentRepoIds.map((id) => ({ id }))
              }
            : undefined,
          settings: {
            ...group.settings,
            ...settings
          },
          ...data
        },
        where: { AND: [accessibleQuery(ability, 'update', 'Group')], id, ...revisionGuard }
      })
      .catch(async (err: unknown) => {
        // P2025 is "no record matched the where clause", which here means a concurrent edit: the
        // findFirst above already matched on id and ability, so only the revision guard can have
        // started failing. It is also what naming a related record that does not exist raises, and
        // that leaves the revision as it was. Anything but a concurrent edit has to surface.
        if (
          revisionGuard.updatedAt &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2025' &&
          !(await this.groupModel.exists({ ...where, ...revisionGuard }))
        ) {
          throw new ConflictException(`Group with ID '${id}' has been modified since it was loaded`);
        }
        throw err;
      });
    // Other writers can change the row between the read above and this write (an archive, a series
    // delete, another admin's update with no revision guard), so only the fields this write sets are
    // named: a difference in any other field is another writer's change.
    const writtenFields = new Set([
      ...Object.keys(data),
      'settings',
      ...(validInstrumentIds ? ['accessibleInstrumentIds'] : []),
      ...(emailTemplates ? ['emailTemplates'] : []),
      ...(instrumentRepoIds ? ['instrumentRepoIds'] : [])
    ]);
    const fields = changedRowFields(group, updated, ['accessibleInstrumentIds', 'instrumentRepoIds']).filter(
      (field) => {
        return writtenFields.has(field);
      }
    );
    await this.auditLogger.logUpdate('GROUP', fields, { groupId: id, userId: currentUser.id });
    return updated;
  }

  /**
   * Retire a group in place of deleting it, or return it to service. Everything that names the group
   * keeps naming a real row, so its records, files and series stay where they are and stay its own;
   * what changes is that membership grants nothing from the next sign-in (`AuthService.login`).
   * Setting the state it already has changes nothing, so an archive keeps its original date, and is
   * not audited.
   */
  private async updateArchivedAt(id: string, isArchived: boolean, currentUser: RequestUser) {
    const where = { AND: [accessibleQuery(currentUser.ability, 'update', 'Group')], id };
    const group = await this.groupModel.findFirst({ where });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${id}`);
    }
    if (Boolean(group.archivedAt) === isArchived) {
      return group;
    }
    const updated = await this.groupModel.update({ data: { archivedAt: isArchived ? new Date() : null }, where });
    await this.auditLogger.log(isArchived ? 'ARCHIVE' : 'UNARCHIVE', 'GROUP', { groupId: id, userId: currentUser.id });
    return updated;
  }

  /**
   * Reject a template list that cannot be resolved later. A duplicate id makes `find()` shadow
   * every match after the first, and an active id pointing at nothing makes the assignment
   * controller fall back to the built-in wording — so participants silently receive the wrong
   * message with nothing logged.
   */
  private validateEmailTemplates(
    emailTemplates: GroupEmailTemplate[] | undefined,
    activeId: null | string | undefined,
    group: { activeAssignmentEmailTemplateId?: null | string; emailTemplates?: GroupEmailTemplate[] }
  ): void {
    const templates = emailTemplates ?? group.emailTemplates ?? [];
    if (emailTemplates) {
      const ids = emailTemplates.map((template) => template.id);
      if (new Set(ids).size !== ids.length) {
        throw new BadRequestException('Each email template must have a unique id');
      }
    }
    // `undefined` leaves the stored value alone; `null` deliberately selects the built-in default.
    const nextActiveId = activeId === undefined ? group.activeAssignmentEmailTemplateId : activeId;
    if (nextActiveId && !templates.some((template) => template.id === nextActiveId)) {
      throw new BadRequestException(`No email template with id '${nextActiveId}' exists in this group`);
    }
  }

  /**
   * Every update is checked, not only one naming the session instrument: removing the instrument from
   * the group's accessible list would otherwise leave every Start Session in the group requiring a
   * form no one in it can open.
   */
  private async validateSessionInstrument(
    {
      accessibleInstrumentIds,
      groupId,
      sessionInstrumentId,
      storedSessionInstrumentId
    }: {
      accessibleInstrumentIds: string[];
      groupId: string;
      sessionInstrumentId: null | string | undefined;
      storedSessionInstrumentId: null | string | undefined;
    },
    options: EntityOperationOptions
  ): Promise<void> {
    // `undefined` leaves the stored value alone; `null` removes it.
    const nextSessionInstrumentId = sessionInstrumentId === undefined ? storedSessionInstrumentId : sessionInstrumentId;
    if (!nextSessionInstrumentId) {
      return;
    }
    if (!accessibleInstrumentIds.includes(nextSessionInstrumentId)) {
      throw new BadRequestException(
        nextSessionInstrumentId === storedSessionInstrumentId
          ? `The group's Session Instrument must be one of its accessible instruments: set the Session Instrument to another form, or to none, before removing instrument '${nextSessionInstrumentId}'`
          : `The group's Session Instrument must be one of its accessible instruments, and instrument '${nextSessionInstrumentId}' is not`
      );
    }
    if (nextSessionInstrumentId !== storedSessionInstrumentId) {
      const instrument = await this.instrumentsService.findById(nextSessionInstrumentId, options, [groupId]);
      if (instrument.kind !== 'FORM') {
        throw new BadRequestException(`The group's Session Instrument must be a form, not '${instrument.kind}'`);
      }
    }
  }
}
