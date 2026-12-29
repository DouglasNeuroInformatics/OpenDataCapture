import { RuntimeException } from '@douglasneuroinformatics/libjs';
import { InjectModel, InjectPrismaClient, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import type { Group } from '@opendatacapture/schemas/group';
import { $CreateSubjectData, $SubjectIdentificationMethod } from '@opendatacapture/schemas/subject';
import type { SubjectIdentificationCounts } from '@opendatacapture/schemas/subject-identification';
import {
  DERIVED_SUBJECT_ID_PATTERNS,
  encodeScopedSubjectId,
  inferSubjectIdentificationMethod,
  removeSubjectIdScope
} from '@opendatacapture/subject-utils';
import type { Prisma } from '@prisma/client';
import { z } from 'zod/v4';

import { accessibleQuery, forcedAppSubject } from '@/auth/ability.utils';
import type { AppAbility } from '@/auth/auth.types';
import type { RuntimePrismaClient } from '@/core/prisma';
import { retryOnWriteConflict } from '@/core/transactions';
import type { EntityOperationOptions } from '@/core/types';
import { StorageService } from '@/storage/storage.service';

import { SubjectNamesService } from './subject-names.service';

const PERSONAL_INFO_FIELDS = ['dateOfBirth', 'firstName', 'lastName', 'sex'] as const;

/**
 * Prisma's MongoDB connector turns `startsWith` into an unescaped regex, so the `$` ending a subject
 * id scope would anchor the pattern and match nothing. A lexical range selects the same ids.
 */
function idsWithPrefix(prefix: string): Prisma.StringFilter {
  const lastCharCode = prefix.charCodeAt(prefix.length - 1);
  return { gte: prefix, lt: prefix.slice(0, -1) + String.fromCharCode(lastCharCode + 1) };
}

/** Leaves out a subject with every one of these fields set, as one identified by name has if it is saved. */
const WITHOUT_PERSONAL_INFO: Prisma.SubjectWhereInput = {
  OR: PERSONAL_INFO_FIELDS.flatMap((field) => [{ [field]: null }, { [field]: { isSet: false } }])
};

@Injectable()
export class SubjectsService {
  constructor(
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
    @InjectModel('Subject') private readonly subjectModel: Model<'Subject'>,
    private readonly loggingService: LoggingService,
    private readonly storageService: StorageService,
    private readonly subjectNamesService: SubjectNamesService
  ) {}

  /**
   * Associate each of the given subjects with a group, in one write rather than one per subject.
   *
   * The membership check is part of the query rather than done by the caller: mongodb arrays admit
   * duplicates, so a caller filtering against a list it read earlier would push the same group id
   * twice if a concurrent request associated the subject in between.
   */
  async addGroupForSubjects(subjectIds: string[], groupId: string, { ability }: EntityOperationOptions = {}) {
    return this.subjectModel.updateMany({
      data: { groupIds: { push: groupId } },
      where: {
        AND: [accessibleQuery(ability, 'update', 'Subject')],
        id: { in: subjectIds },
        NOT: { groupIds: { has: groupId } }
      }
    });
  }

  /**
   * Refuses a custom id that would reach a subject the caller cannot read, or create one in the scope
   * of a group other than the session's, whose own users could then not use that id. A custom id
   * identifies a subject only within one group, where a derived id names the same person in every
   * group and is never refused.
   *
   * Unscoped, because it looks for subjects the caller cannot read. One error covers every refusal and
   * names nothing, or a batch of guesses would report which ids exist.
   */
  async assertCustomIdsUsable(
    ids: string[],
    { currentUser, group }: { currentUser: RequestUser; group: null | Pick<Group, 'name'> }
  ) {
    const customIds = ids.filter((id) => inferSubjectIdentificationMethod(id) === 'CUSTOM_ID');
    const subjects = await this.subjectModel.findMany({
      select: { groupIds: true, id: true },
      where: { id: { in: customIds } }
    });
    const sessionScope = encodeScopedSubjectId('', { groupName: group?.name ?? DEFAULT_GROUP_NAME });

    const isAnySubjectRefused = subjects.some(({ groupIds, id }) => {
      if (currentUser.ability.can('read', forcedAppSubject('Subject', { groupIds }))) {
        return false;
      } else if (groupIds.length > 0) {
        return true;
      } else if (!group) {
        // The web app starts a session without a group only for a user who belongs to none.
        return currentUser.groups.length > 0;
      }
      // A request that failed between creating the subject and enrolling it leaves it in no group, and
      // must work when sent again. The default scope belongs to sessions without a group, so a group
      // given the same name, which its manager can do, does not own the ids that carry it.
      return group.name === DEFAULT_GROUP_NAME || !id.startsWith(sessionScope);
    });
    const existingIds = new Set(subjects.map(({ id }) => id));
    const idsOutsideSessionScope = customIds.filter((id) => !existingIds.has(id) && !id.startsWith(sessionScope));

    if (isAnySubjectRefused || (await this.isAnyScopedToGroup(idsOutsideSessionScope))) {
      throw new ConflictException('A custom ID in this request is not available');
    }
  }

  async count(where: Prisma.SubjectWhereInput = {}, { ability }: EntityOperationOptions = {}) {
    return this.subjectModel.count({
      where: { AND: [accessibleQuery(ability, 'read', 'Subject'), where] }
    });
  }

  /**
   * How many subjects in the instance, in any group, each method identifies, read from the shape of
   * their ids: a subject identified by name may have none saved, and a custom-id one may store every
   * field a name hash is made from, so nothing but the id tells the three apart. Unscoped, for the
   * administrator turning a method off for everyone.
   */
  async countByIdentificationMethod(): Promise<SubjectIdentificationCounts> {
    const rows = await this.subjectModel.aggregateRaw({
      pipeline: [
        {
          $group: {
            _id: {
              $switch: {
                branches: Object.entries(DERIVED_SUBJECT_ID_PATTERNS).map(([method, pattern]) => ({
                  case: { $regexMatch: { input: '$_id', regex: pattern.source } },
                  then: method
                })),
                default: 'CUSTOM_ID'
              }
            },
            count: { $sum: 1 }
          }
        }
      ]
    });
    const counts = z.array(z.object({ _id: $SubjectIdentificationMethod, count: z.number() })).parse(rows);
    return {
      CUSTOM_FIELDS: 0,
      CUSTOM_ID: 0,
      PERSONAL_INFO: 0,
      ...Object.fromEntries(counts.map(({ _id, count }) => [_id, count]))
    };
  }

  /** Takes no name: only `createMany` saves one, where the instance's setting decides. */
  async create({
    createdAt,
    dateOfBirth,
    id,
    sex
  }: Omit<$CreateSubjectData, 'firstName' | 'lastName'> & {
    /** for demo purposes need to set createdAt manually */
    createdAt?: Date;
  }) {
    if (await this.subjectModel.exists({ id })) {
      throw new ConflictException('A subject with the provided demographic information already exists');
    }
    return this.subjectModel.create({
      data: {
        createdAt,
        dateOfBirth,
        groupIds: [],
        id,
        sex
      }
    });
  }

  async createMany(data: $CreateSubjectData[], { ability }: EntityOperationOptions = {}) {
    // keyed by id so duplicates within the request collapse, keeping the first entry for each
    const requested = new Map<string, $CreateSubjectData>();
    for (const subject of data) {
      if (!requested.has(subject.id)) {
        requested.set(subject.id, subject);
      }
    }

    //find the list of subject ids that already exist
    const existingSubjects = await this.subjectModel.findMany({
      select: { id: true },
      where: {
        AND: [accessibleQuery(ability, 'read', 'Subject')],
        id: { in: Array.from(requested.keys()) }
      }
    });

    //create a set of existing ids in the database to filter our to-be-created ids with
    const existingIds = new Set(existingSubjects.map((subj) => subj.id));

    // The whole entry is kept, not just the id: a subject identified by personal info carries
    // demographics that would otherwise be dropped on creation.
    const subjectsToCreate = Array.from(requested.values()).filter((subject) => !existingIds.has(subject.id));

    //if there are none left to create do not follow through with the command
    if (subjectsToCreate.length < 1) {
      return subjectsToCreate;
    }
    const createManyArgs = ({ isNameSavingEnabled }: { isNameSavingEnabled: boolean }) => ({
      // Named explicitly rather than spread: callers hand this whole Prisma rows, and a spread would
      // carry fields that are not the caller's to set.
      data: subjectsToCreate.map(({ dateOfBirth, firstName, id, lastName, sex }) => ({
        dateOfBirth,
        groupIds: [],
        id,
        sex,
        ...(isNameSavingEnabled && { firstName, lastName })
      })),
      ...accessibleQuery(ability, 'create', 'Subject')
    });

    const isNameSent = subjectsToCreate.some(({ firstName, lastName }) => firstName ?? lastName);
    if (!isNameSent || !(await this.subjectNamesService.isSavingEnabled())) {
      return this.subjectModel.createMany(createManyArgs({ isNameSavingEnabled: false }));
    }
    // Read again where it cannot change before the names are saved: turning saving off deletes them,
    // and would miss one saved just after.
    return retryOnWriteConflict(() => {
      return this.prismaClient.$transaction(async (transaction) => {
        const isNameSavingEnabled = await this.subjectNamesService.isSavingEnabledForWrite(transaction);
        return transaction.subject.createMany(createManyArgs({ isNameSavingEnabled }));
      });
    });
  }

  async deleteById(
    id: string,
    { ability, force }: EntityOperationOptions & { force?: boolean } = {}
  ): Promise<{ deletedRecordCount: number }> {
    const where = { AND: [accessibleQuery(ability, 'delete', 'Subject')], id };
    const subject = await this.subjectModel.findFirst({ where });
    if (!subject) {
      throw new NotFoundException(`Failed to find subject with id: ${id}`);
    }
    if (!force) {
      await this.subjectModel.delete({ where });
      return { deletedRecordCount: 0 };
    }
    // Unscoped, so the assignments the caller cannot delete are seen and refused here, where a scoped
    // read would hide them until the subject delete failed on them.
    const assignments = await this.prismaClient.assignment.findMany({
      select: { groupId: true, id: true },
      where: { subjectId: subject.id }
    });
    if (
      ability &&
      assignments.some((assignment) => ability.cannot('delete', forcedAppSubject('Assignment', assignment)))
    ) {
      throw new ConflictException(`Subject '${id}' has assignments you do not have permission to delete`);
    }
    const recordWhere = { AND: [accessibleQuery(ability, 'delete', 'InstrumentRecord')], subjectId: subject.id };
    const records = await this.prismaClient.instrumentRecord.findMany({
      select: { id: true },
      where: recordWhere
    });
    const recordIds = records.map((record) => record.id);
    const files = await this.prismaClient.instrumentRecordFile.findMany({
      where: { recordId: { in: recordIds } }
    });
    const [, deletedRecords] = await this.prismaClient.$transaction([
      this.prismaClient.instrumentRecordFile.deleteMany({ where: { id: { in: files.map((file) => file.id) } } }),
      this.prismaClient.instrumentRecord.deleteMany({
        where: { ...recordWhere, id: { in: recordIds } }
      }),
      this.prismaClient.assignment.deleteMany({
        where: { id: { in: assignments.map((assignment) => assignment.id) } }
      }),
      this.prismaClient.session.deleteMany({
        where: { AND: [accessibleQuery(ability, 'delete', 'Session')], subjectId: subject.id }
      }),
      this.prismaClient.subject.delete({ where })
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
          `Failed to delete storage objects after deleting subject '${id}'; orphaned objects require cleanup`,
          { cause: error, details: { files: storageFiles } }
        )
      );
    }
    return { deletedRecordCount: deletedRecords.count };
  }

  async find(
    { groupId, hasRecord }: { groupId?: string; hasRecord?: boolean } = {},
    { ability }: EntityOperationOptions = {}
  ) {
    const groupInput = groupId ? { groupIds: { has: groupId } } : {};
    if (hasRecord) {
      return this.subjectModel.findMany({
        where: {
          AND: [
            accessibleQuery(ability, 'read', 'Subject'),
            groupInput,
            { id: { in: await this.querySubjectIdsWithRecords(groupId, ability) } }
          ]
        }
      });
    }
    return this.subjectModel.findMany({
      where: {
        AND: [accessibleQuery(ability, 'read', 'Subject'), groupInput]
      }
    });
  }

  async findById(id: string, { ability }: EntityOperationOptions = {}) {
    const subject = await this.subjectModel.findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'Subject'), { id }] }
    });
    if (!subject) {
      throw new NotFoundException(`Failed to find subject with id: ${id}`);
    }
    return subject;
  }

  /**
   * The ids of a group's subjects that are identified by a custom id: those missing at least one of
   * the fields a personal-info id is hashed from, whose id has a custom id's shape.
   *
   * On MongoDB a Prisma `null` filter does not match a document where the field is absent, so each
   * field is matched on both `null` and `isSet: false`.
   */
  async findCustomIds(groupId: string, { ability }: EntityOperationOptions = {}): Promise<string[]> {
    const subjects = await this.subjectModel.findMany({
      select: { id: true },
      where: {
        AND: [accessibleQuery(ability, 'read', 'Subject'), { groupIds: { has: groupId } }, WITHOUT_PERSONAL_INFO]
      }
    });
    // A subject identified by name or by custom fields may have no name saved either, so only the
    // shape of its id tells it apart.
    return subjects.map((subject) => subject.id).filter((id) => inferSubjectIdentificationMethod(id) === 'CUSTOM_ID');
  }

  /**
   * The custom ids a session without a group produces. Matched on the id's scope rather than on
   * `groupIds`, because a later session, upload or assignment in a group adds that group to the
   * subject without changing its id.
   */
  async findDefaultGroupCustomIds({ ability }: EntityOperationOptions = {}): Promise<string[]> {
    const defaultScope = { groupName: DEFAULT_GROUP_NAME };
    const subjects = await this.subjectModel.findMany({
      select: { id: true },
      where: {
        AND: [
          accessibleQuery(ability, 'read', 'Subject'),
          { id: idsWithPrefix(encodeScopedSubjectId('', defaultScope)) },
          WITHOUT_PERSONAL_INFO
        ]
      }
    });
    // A group named, say, "root$Lab" scopes its ids to `root$Lab$`, which starts with the default scope.
    return subjects
      .map((subject) => subject.id)
      .filter((id) => encodeScopedSubjectId(removeSubjectIdScope(id), defaultScope) === id);
  }

  /**
   * The groups of the subject with this id, or null when there is none. Unscoped, because a subject
   * in a group the caller cannot read is still the subject with this id, and only its group ids leave
   * the service.
   */
  async findGroupIds(id: string): Promise<null | string[]> {
    const subject = await this.subjectModel.findFirst({ select: { groupIds: true }, where: { id } });
    return subject?.groupIds ?? null;
  }

  /**
   * Whether any subject in the instance, in any group, has an id derived from the custom fields. It
   * is deliberately unscoped: the definition locks for everyone once anyone has used it.
   */
  async hasCustomFieldsSubjects(): Promise<boolean> {
    // Prisma has no regex filter, and only the whole shape tells a custom-fields id from a custom id
    // scoped to a group named, say, "cf lab". Anchored on a literal prefix, the pattern is read from
    // the `_id` index.
    const subjects = await this.subjectModel.findRaw({
      filter: { _id: { $regex: DERIVED_SUBJECT_ID_PATTERNS.CUSTOM_FIELDS.source } },
      options: { limit: 1, projection: { _id: 1 } }
    });
    return z.array(z.unknown()).parse(subjects).length > 0;
  }

  /**
   * Undoes `addGroupForSubjects` for one subject whose groups were `groupIdsBefore`, for a request
   * rolling back what it wrote a moment ago, so unscoped. Prisma has no `$pull` for a scalar list, so
   * the list is set back only while it is exactly what the push left: a concurrent change to it is
   * kept. A concurrent push of the same group changes nothing, so the caller checks that no other
   * session of the subject still needs the group.
   */
  async removeAddedGroup(
    subjectId: string,
    { groupId, groupIdsBefore }: { groupId: string; groupIdsBefore: string[] }
  ) {
    await this.subjectModel.updateMany({
      data: { groupIds: { set: groupIdsBefore } },
      where: { groupIds: { equals: [...groupIdsBefore, groupId] }, id: subjectId }
    });
  }

  /** Whether any of the ids carries the scope of a group, archived ones included. Only a boolean leaves it. */
  private async isAnyScopedToGroup(ids: string[]): Promise<boolean> {
    if (ids.length === 0) {
      return false;
    }
    const groups = await this.prismaClient.group.findMany({ select: { name: true } });
    return groups.some(({ name }) => {
      const scope = encodeScopedSubjectId('', { groupName: name });
      return ids.some((id) => id.startsWith(scope));
    });
  }

  /**
   * The ids of subjects having at least one record, for the "with records only" filter.
   *
   * Grouped by the database rather than deduplicated after the fact: `distinct` is applied by the
   * prisma query engine, so it returns one row per *record* over the wire and collapses them only
   * once they have arrived.
   *
   * Deliberately not expressed as an `instrumentRecords: { some: ... }` relation filter on Subject.
   * On mongodb prisma compiles that into a $lookup over the whole record collection, which measured
   * far slower than either form here and carries the 100 MiB per-document ceiling that made the same
   * construct fail outright elsewhere.
   */
  private async querySubjectIdsWithRecords(groupId?: string, ability?: AppAbility): Promise<string[]> {
    // `accessibleQuery` throws rather than returning a restrictive filter when the ability holds no
    // rule for the subject at all, and a STANDARD user holds `create` but not `read` on
    // InstrumentRecord. This route's guard names `read Subject`, so such a caller reaches here; no
    // readable records means no subjects qualify.
    if (ability && !ability.can('read', 'InstrumentRecord')) {
      return [];
    }
    // The accessibleQuery clause also drops records whose groupId is null: a group manager's rule is
    // `groupId: { in: [...] }`, and prisma's `in` never matches null. That is intended — an
    // admin-created, ungrouped record should not make a subject count as "with records" for a
    // manager — but it is invisible at this call site, so it is recorded here.
    const groups = await this.prismaClient.instrumentRecord.groupBy({
      by: ['subjectId'],
      where: {
        AND: [accessibleQuery(ability, 'read', 'InstrumentRecord'), groupId ? { groupId } : {}]
      }
    });
    return groups.map((group) => group.subjectId);
  }
}
