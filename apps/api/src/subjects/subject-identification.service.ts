import { randomBytes } from 'node:crypto';

import { InjectModel, InjectPrismaClient } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import {
  ConflictException,
  Injectable,
  PreconditionFailedException,
  ServiceUnavailableException
} from '@nestjs/common';
import { $SubjectIdentificationMethod } from '@opendatacapture/schemas/subject';
import { DEFAULT_OFFERED_SUBJECT_IDENTIFICATION_METHODS } from '@opendatacapture/schemas/subject-identification';
import type {
  $UpdateSubjectIdentificationSettingsData,
  SubjectIdentificationSettings
} from '@opendatacapture/schemas/subject-identification';
import type { Prisma, SetupState } from '@prisma/client';

import { AuditLogger } from '@/audit/audit.logger';
import type { RuntimePrismaClient } from '@/core/prisma';
import { retryOnWriteConflict } from '@/core/transactions';

import { SubjectNamesService } from './subject-names.service';
import { SubjectsService } from './subjects.service';

/**
 * The PBKDF2 iteration count given to a new definition. It is stored with the definition, so raising
 * it here changes only the instances that define their fields afterwards.
 */
const CUSTOM_FIELDS_ITERATIONS = 600_000;

const CUSTOM_FIELDS_SALT_BYTES = 32;

/** As long as MongoDB lets a transaction run; Prisma's own limit is five seconds. */
const NAME_DELETION_TIMEOUT_MILLISECONDS = 60_000;

@Injectable()
export class SubjectIdentificationService {
  constructor(
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
    @InjectModel('SetupState') private readonly setupStateModel: Model<'SetupState'>,
    private readonly auditLogger: AuditLogger,
    private readonly subjectNamesService: SubjectNamesService,
    private readonly subjectsService: SubjectsService
  ) {}

  async getSettings(): Promise<SubjectIdentificationSettings> {
    const setupState = await this.setupStateModel.findFirst({ select: { subjectIdentificationSettings: true } });
    const [firstOfferedMethod, ...otherOfferedMethods] =
      setupState?.subjectIdentificationSettings?.offeredMethods ?? [];
    const customFields = setupState?.subjectIdentificationSettings?.customFields ?? null;
    return {
      customFields,
      isCustomFieldsLocked: customFields !== null && (await this.subjectsService.hasCustomFieldsSubjects()),
      isNameSavingEnabled: await this.subjectNamesService.isSavingEnabled(),
      offeredMethods: firstOfferedMethod
        ? [firstOfferedMethod, ...otherOfferedMethods]
        : DEFAULT_OFFERED_SUBJECT_IDENTIFICATION_METHODS
    };
  }

  async updateSettings(
    data: $UpdateSubjectIdentificationSettingsData,
    currentUser: RequestUser
  ): Promise<SubjectIdentificationSettings> {
    if (data.isNameSavingEnabled === false) {
      await this.turnNameSavingOff(data, currentUser);
    } else {
      await this.setupStateModel.update(this.buildSettingsUpdate(data, await this.findUpdatableSetupState(data)));
    }
    return this.getSettings();
  }

  private buildSettingsUpdate(
    { customFields, isNameSavingEnabled, offeredMethods }: $UpdateSubjectIdentificationSettingsData,
    setupState: SetupState
  ) {
    const stored = setupState.subjectIdentificationSettings?.customFields;
    const settings = {
      customFields: customFields && {
        ...customFields,
        iterations: stored?.iterations ?? CUSTOM_FIELDS_ITERATIONS,
        salt: stored?.salt ?? randomBytes(CUSTOM_FIELDS_SALT_BYTES).toString('hex')
      },
      isNameSavingEnabled,
      // Stored in one fixed order, so the first offered method a form falls back to is predictable.
      offeredMethods: $SubjectIdentificationMethod.options.filter((method) => offeredMethods.includes(method))
    };
    return {
      // An update leaves a field that is undefined as it is stored, which a set would remove.
      data: { subjectIdentificationSettings: { upsert: { set: settings, update: settings } } },
      where: { id: setupState.id }
    } satisfies Prisma.SetupStateUpdateArgs;
  }

  /** The stored setup state, once the update is known to change nothing a subject's id depends on. */
  private async findUpdatableSetupState({
    customFields,
    expectedIsCustomFieldsLocked
  }: $UpdateSubjectIdentificationSettingsData): Promise<SetupState> {
    const setupState = await this.setupStateModel.findFirst();
    if (!setupState?.isSetup) {
      throw new ServiceUnavailableException('Cannot update subject identification settings before setup');
    }
    const stored = setupState.subjectIdentificationSettings?.customFields ?? null;
    // The values typed into the fields are never stored, so once an id has been derived from them, a
    // different salt, iteration count or list of fields could never produce that id again. A `cf_` id
    // with no definition stored (one uploaded, say) matches no definition, so there is none to protect.
    if (stored && (await this.subjectsService.hasCustomFieldsSubjects())) {
      if (!expectedIsCustomFieldsLocked) {
        throw new ConflictException(
          'The custom identifying fields were locked by a subject identified after this definition was read'
        );
      } else if (!customFields) {
        throw new ConflictException(
          'The custom identifying fields cannot be removed once a subject has been identified with them'
        );
      } else if (customFields.fields.length !== stored.fields.length) {
        throw new ConflictException(
          'The number of custom identifying fields cannot change once a subject has been identified with them'
        );
      }
    }
    return setupState;
  }

  /**
   * Stores the settings, deletes every saved name and records the deletion, or does none of them. A
   * session that is saving a name meanwhile conflicts with this, see
   * `SubjectNamesService.isSavingEnabledForWrite`. Each attempt reads everything it relies on again.
   */
  private async turnNameSavingOff(data: $UpdateSubjectIdentificationSettingsData, currentUser: RequestUser) {
    await retryOnWriteConflict(async () => {
      const settingsUpdate = this.buildSettingsUpdate(data, await this.findUpdatableSetupState(data));
      return this.prismaClient.$transaction(
        async (transaction) => {
          // First, so that a conflict shows before the deletion and not after it.
          await transaction.setupState.update(settingsUpdate);
          const { subjectCount } = await this.subjectNamesService.deleteAllNames(transaction);
          // None left is never refused: it is what a request sent again finds, after one whose answer was lost.
          if (subjectCount > 0) {
            if (data.expectedSavedNameCount !== undefined && data.expectedSavedNameCount !== subjectCount) {
              throw new PreconditionFailedException(
                `Expected ${data.expectedSavedNameCount} subjects with a saved name, but there are ${subjectCount}`
              );
            }
            await this.auditLogger.logUpdate(
              'SUBJECT',
              ['firstName', 'lastName'],
              { groupId: null, metadata: { subjectCount: String(subjectCount) }, userId: currentUser.id },
              { transaction }
            );
          }
          // Again, outside what the transaction sees: the deletion can be long, and the first subject
          // identified by the custom fields may have arrived meanwhile.
          await this.findUpdatableSetupState(data);
        },
        { timeout: NAME_DELETION_TIMEOUT_MILLISECONDS }
      );
    });
  }
}
