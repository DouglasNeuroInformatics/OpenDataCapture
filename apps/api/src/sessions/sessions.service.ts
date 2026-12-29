import { InjectModel, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import type { Group } from '@opendatacapture/schemas/group';
import type { $CreateSessionData } from '@opendatacapture/schemas/session';
import type { Prisma, Session } from '@prisma/client';
import { ObjectId } from 'mongodb';

import { accessibleQuery, forcedAppSubject } from '@/auth/ability.utils';
import type { RuntimePrismaClient } from '@/core/prisma';
import type { EntityOperationOptions } from '@/core/types';
import { GroupsService } from '@/groups/groups.service';
import { SubjectsService } from '@/subjects/subjects.service';
import { UsersService } from '@/users/users.service';

type SessionOperationOptions = EntityOperationOptions & {
  /** The transaction to read or create sessions in. Creating one still writes its subject outside it. */
  transaction?: Pick<RuntimePrismaClient, 'session'>;
};

/** The batched form of `$CreateSessionData`: what varies per session, and what the batch shares. */
type CreateSessionOptions = Pick<SessionOperationOptions, 'transaction'> & {
  /** Whom the sessions are created for. A caller inside the API leaves it out, and is not restricted. */
  currentUser?: RequestUser;
  /**
   * Refuse to create a subject. A subject missing from the database is reported as not found rather
   * than created, for a caller that already knows the subject exists and must not bring back one
   * that was deleted in the meantime.
   */
  requireExistingSubjects?: boolean;
};

type CreateManySessionsData = Pick<$CreateSessionData, 'groupId' | 'type' | 'username'> & {
  entries: Pick<$CreateSessionData, 'date' | 'subjectData'>[];
};

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel('Session') private readonly sessionModel: Model<'Session'>,
    private readonly groupsService: GroupsService,
    private readonly loggingService: LoggingService,
    private readonly subjectsService: SubjectsService,
    private readonly usersService: UsersService
  ) {}

  async count(where: Prisma.SessionWhereInput = {}, { ability }: EntityOperationOptions = {}) {
    return this.sessionModel.count({
      where: { AND: [accessibleQuery(ability, 'read', 'Session'), where] }
    });
  }

  async create(
    { date, groupId, subjectData, type, username }: $CreateSessionData,
    options?: CreateSessionOptions
  ): Promise<Session> {
    const [session] = await this.createMany(
      {
        entries: [{ date, subjectData }],
        groupId,
        type,
        username
      },
      options
    );
    return session!;
  }

  /**
   * Create one session per entry, in a fixed number of queries rather than a fixed number per entry.
   *
   * Returned in the same order as `entries`, so a caller can pair each session with the input that
   * produced it without a second lookup.
   */
  async createMany(
    { entries, groupId, type, username }: CreateManySessionsData,
    { currentUser, requireExistingSubjects = false, transaction }: CreateSessionOptions = {}
  ): Promise<Session[]> {
    if (entries.length === 0) {
      return [];
    }
    this.loggingService.debug({ message: `Attempting to create ${entries.length} session(s)` });

    const ability = currentUser?.ability;
    const user = username ? await this.usersService.findByUsername(username, { ability }) : null;
    const group: Group | null = groupId ? await this.groupsService.findById(groupId, { ability }) : null;

    // The subject writes are left unscoped. A caller's `read Subject` rule covers only its own
    // groups, so a scoped existence check would miss a subject from another group and try to create
    // it again, and a STANDARD caller holds no `update Subject` rule for the group association. A
    // caller who can identify a person may therefore link them to a group from outside theirs, which
    // is wanted of a derived id but not of a custom one, so the custom ids are checked first.
    const subjectIds = Array.from(new Set(entries.map((entry) => entry.subjectData.id)));
    if (currentUser) {
      await this.subjectsService.assertCustomIdsUsable(subjectIds, { currentUser, group });
    }
    if (requireExistingSubjects) {
      const existingCount = await this.subjectsService.count({ id: { in: subjectIds } });
      if (existingCount !== subjectIds.length) {
        throw new NotFoundException('Failed to find every subject to create a session for');
      }
    } else {
      await this.subjectsService.createMany(entries.map((entry) => entry.subjectData));
    }
    if (group) {
      await this.subjectsService.addGroupForSubjects(subjectIds, group.id);
    }

    // Generated up front so the sessions can be read back in the order they were requested;
    // createMany does not return the documents it inserted.
    const ids = entries.map(() => new ObjectId().toHexString());

    await (transaction?.session ?? this.sessionModel).createMany({
      data: entries.map((entry, index) => ({
        date: entry.date,
        groupId: group?.id ?? null,
        id: ids[index]!,
        subjectId: entry.subjectData.id,
        type,
        userId: user?.id ?? null
      }))
    });

    // The caller never receives these sessions if the read-back fails, so it cannot roll them back.
    try {
      return await this.readBackInOrder(ids, transaction);
    } catch (err) {
      await this.deleteByIds(ids);
      throw err;
    }
  }

  async deleteById(id: string, { ability }: EntityOperationOptions = {}) {
    return this.sessionModel.delete({
      where: { AND: [accessibleQuery(ability, 'delete', 'Session')], id }
    });
  }

  async deleteByIds(ids: string[], { ability }: EntityOperationOptions = {}) {
    return this.sessionModel.deleteMany({
      where: {
        AND: [accessibleQuery(ability, 'delete', 'Session')],
        id: {
          in: ids
        }
      }
    });
  }

  async findAllIncludeUsernames(groupId?: string, { ability }: EntityOperationOptions = {}) {
    const sessionsWithUsers = await this.sessionModel.findMany({
      include: {
        subject: true,
        user: {
          select: {
            username: true
          }
        }
      },
      where: {
        AND: [accessibleQuery(ability, 'read', 'Session'), { groupId }]
      }
    });
    if (sessionsWithUsers.length < 1) {
      throw new NotFoundException(`Failed to find users`);
    }
    return sessionsWithUsers;
  }

  async findById(id: string, { ability, transaction }: SessionOperationOptions = {}) {
    const session = await (transaction?.session ?? this.sessionModel).findFirst({
      where: { AND: [accessibleQuery(ability, 'read', 'Session')], id }
    });
    if (!session) {
      throw new NotFoundException(`Failed to find session with ID: ${id}`);
    }
    return session;
  }

  /**
   * The session with this id, when the caller may add a record to it: it is one they can read, one they
   * started in a group of theirs, or one without a group when they belong to none. The last two are how
   * the web app works for an account granted no `read Session`, which administering an instrument does
   * not call for, and for one in no group. Unscoped, since that is wider than `read Session`.
   */
  async findRecordableById(id: string, { ability, groups, id: userId }: RequestUser): Promise<null | Session> {
    const session = await this.sessionModel.findFirst({ where: { id } });
    if (!session) {
      return null;
    } else if (ability.can('read', forcedAppSubject('Session', session))) {
      return session;
    } else if (session.groupId === null) {
      return groups.length === 0 ? session : null;
    }
    return session.userId === userId && groups.some((group) => group.id === session.groupId) ? session : null;
  }

  private async readBackInOrder(ids: string[], transaction: SessionOperationOptions['transaction']) {
    const created = await (transaction?.session ?? this.sessionModel).findMany({
      include: { subject: true },
      where: { id: { in: ids } }
    });
    const byId = new Map(created.map((session) => [session.id, session]));
    return ids.map((id) => {
      const session = byId.get(id);
      if (!session) {
        throw new InternalServerErrorException(`Failed to read back created session with id: ${id}`);
      }
      return session;
    });
  }
}
