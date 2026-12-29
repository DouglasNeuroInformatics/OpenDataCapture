import { LoggingService } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import { inferSubjectIdentificationMethod } from '@opendatacapture/subject-utils';
import type { Session } from '@prisma/client';

import { forcedAppSubject } from '@/auth/ability.utils';
import { GroupsService } from '@/groups/groups.service';
import { InstrumentRecordsService } from '@/instrument-records/instrument-records.service';
import { InstrumentsService } from '@/instruments/instruments.service';
import { SessionsService } from '@/sessions/sessions.service';
import { SubjectIdentificationService } from '@/subjects/subject-identification.service';
import { SubjectsService } from '@/subjects/subjects.service';

/**
 * A session started over HTTP, which is where a group's session instrument is required. The gateway
 * synchronizer, CSV upload and the demo seeder create sessions through `SessionsService` directly, so
 * none of them is asked for one.
 */
@Injectable()
export class StartSessionService {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly instrumentRecordsService: InstrumentRecordsService,
    private readonly instrumentsService: InstrumentsService,
    private readonly loggingService: LoggingService,
    private readonly sessionsService: SessionsService,
    private readonly subjectIdentificationService: SubjectIdentificationService,
    private readonly subjectsService: SubjectsService
  ) {}

  async start(
    { customFieldsRevision, sessionInstrumentAnswers, ...data }: $StartSessionData,
    currentUser: RequestUser
  ): Promise<Session> {
    if (inferSubjectIdentificationMethod(data.subjectData.id) === 'CUSTOM_FIELDS') {
      await this.subjectIdentificationService.assertCurrentCustomFieldsRevision(customFieldsRevision);
    }
    const { ability } = currentUser;
    const group = data.groupId ? await this.groupsService.findById(data.groupId, { ability }) : null;
    // Checked against the session's group, as the record of its session instrument is below: a rule
    // confined to other groups passes the route guard, which checks the type alone.
    if (!ability.can('create', forcedAppSubject('Session', { groupId: group?.id ?? null }))) {
      throw new ForbiddenException(
        group
          ? `Insufficient permissions to start a session in group '${group.name}'`
          : 'Insufficient permissions to start a session outside a group'
      );
    }
    const sessionInstrumentId = group?.settings.sessionInstrumentId;
    if (!group || !sessionInstrumentId) {
      if (sessionInstrumentAnswers) {
        throw new UnprocessableEntityException(
          "Answers to a session instrument were sent, but the session's group requires no session instrument"
        );
      }
      return this.sessionsService.create(data, { currentUser });
    }
    if (sessionInstrumentAnswers?.instrumentId !== sessionInstrumentId) {
      throw new UnprocessableEntityException(
        `Group '${group.name}' requires its session instrument '${sessionInstrumentId}' to be completed to start a session`
      );
    }
    // Checked against this group: a rule confined to other groups would pass a check of the type alone.
    if (!ability.can('create', forcedAppSubject('InstrumentRecord', { groupId: group.id }))) {
      throw new ForbiddenException(
        `Starting a session in group '${group.name}' creates a record of its session instrument, which requires permission to create instrument records`
      );
    }

    // Refused before anything is written, so answers the instrument rejects create no subject either.
    const instrument = await this.instrumentsService.findById(sessionInstrumentId, { ability }, [group.id]);
    this.instrumentRecordsService.assertRecordable(instrument);
    this.instrumentRecordsService.parseData(instrument, sessionInstrumentAnswers.data);

    // Unscoped, as the rollback is: a scoped lookup would miss a subject in another group.
    const groupIdsBefore = await this.subjectsService.findGroupIds(data.subjectData.id);
    const session = await this.sessionsService.create(data, { currentUser });
    try {
      await this.instrumentRecordsService.create(
        {
          data: sessionInstrumentAnswers.data,
          date: session.date,
          groupId: group.id,
          instrumentId: sessionInstrumentId,
          sessionId: session.id,
          subjectId: session.subjectId
        },
        { ability }
      );
    } catch (err) {
      // The failure the caller gets is the record's, whatever happens to the rollback.
      await this.rollBack(session, group.id, groupIdsBefore).catch((rollbackError: unknown) => {
        this.loggingService.error(
          new Error(`Failed to roll back session '${session.id}' after its session instrument record failed`, {
            cause: rollbackError
          })
        );
      });
      throw err;
    }
    return session;
  }

  /**
   * Undoes what creating the session wrote. Unscoped, as `SessionsService.createMany` rolls back: the
   * caller may create sessions and subjects without being allowed to delete them, and these were
   * written by this request a moment ago.
   */
  private async rollBack(session: Session, groupId: string, groupIdsBefore: null | string[]) {
    await this.sessionsService.deleteById(session.id);
    if (!groupIdsBefore) {
      await this.subjectsService.deleteById(session.subjectId);
    } else if (!groupIdsBefore.includes(groupId)) {
      // A session another request started for the subject in this group since needs the group kept,
      // and its own push of the group left the list as this one's did, so only its session shows it.
      const sessionsLeftInGroup = await this.sessionsService.count({ groupId, subjectId: session.subjectId });
      if (sessionsLeftInGroup === 0) {
        await this.subjectsService.removeAddedGroup(session.subjectId, { groupId, groupIdsBefore });
      }
    }
  }
}
