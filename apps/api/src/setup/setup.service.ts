import { createHash, timingSafeEqual } from 'node:crypto';

import { isPlainObject } from '@douglasneuroinformatics/libjs';
import { ConfigService, InjectModel, InjectPrismaClient, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException
} from '@nestjs/common';
import { DEFAULT_ACTIVE_LANGUAGES, DEFAULT_SERIES_COMPLETION_ANIMATION } from '@opendatacapture/schemas/core';
import { isMailEnabled } from '@opendatacapture/schemas/mail';
import { $BrandingConfig, DEFAULT_DISPLAY_TIME_ZONE, DEFAULT_TABLE_COLOR_MODE } from '@opendatacapture/schemas/setup';
import type {
  $InitAppOptions,
  $UpdateSetupStateData,
  CreateAdminData,
  SetupState,
  SetupTokenRefusal
} from '@opendatacapture/schemas/setup';

import { ensureDatabaseIndexes } from '@/core/prisma';
import type { RuntimePrismaClient } from '@/core/prisma';
import { DemoService } from '@/demo/demo.service';
import { InstrumentReposService } from '@/instrument-repos/instrument-repos.service';
import { UsersService } from '@/users/users.service';

// The shared collection of instruments maintained by the Douglas Neuroinformatics team. It is used by
// virtually every deployment, so every fresh installation is seeded with it automatically.
const DEFAULT_INSTRUMENT_REPO_URL = 'https://github.com/DouglasNeuroInformatics/ODC_Instruments';

/** Hashed first because `timingSafeEqual` throws on values of different lengths. */
function isSameSecret(received: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(received), hash(expected));
}

@Injectable()
export class SetupService {
  constructor(
    @InjectPrismaClient() private readonly prismaClient: RuntimePrismaClient,
    @InjectModel('SetupState') private readonly setupStateModel: Model<'SetupState'>,
    private readonly configService: ConfigService,
    private readonly demoService: DemoService,
    private readonly instrumentReposService: InstrumentReposService,
    private readonly loggingService: LoggingService,
    private readonly usersService: UsersService
  ) {}

  async createAdmin(admin: CreateAdminData) {
    return this.usersService.create({ ...admin, basePermissionLevel: 'ADMIN', groupIds: [] });
  }

  async delete(): Promise<void> {
    const isTest = this.configService.get('NODE_ENV') === 'test';
    if (!isTest) {
      throw new ForbiddenException('Cannot access outside of test');
    }
    await this.resetDatabase();
  }

  async getState() {
    const savedOptions = await this.getSavedOptions();
    // The stored value is validated against the schema so that scalar columns
    // (e.g. `loginTheme`) are narrowed to their expected literal union types.
    // Note: unknown keys are stripped here, so a stale dev server running an
    // older $BrandingConfig will silently drop newer branding fields on read.
    const branding = $BrandingConfig.nullable().safeParse(savedOptions?.branding ?? null);
    // The column is `Language[]`, so an unknown code cannot be stored and nothing needs parsing.
    // The destructure is only what carries the non-empty guarantee into the type: the default
    // covers a document written before this setting existed, and this covers an instance with no
    // setup document at all.
    const [fallbackLanguage, ...otherLanguages] = savedOptions?.activeLanguages ?? [];
    const isGatewayEnabled = this.configService.get('GATEWAY_ENABLED');
    return {
      activeLanguages: fallbackLanguage ? [fallbackLanguage, ...otherLanguages] : DEFAULT_ACTIVE_LANGUAGES,
      branding: branding.success ? branding.data : null,
      defaultAssignmentDurationDays: savedOptions?.defaultAssignmentDurationDays ?? null,
      displayTimeZone: savedOptions?.displayTimeZone ?? DEFAULT_DISPLAY_TIME_ZONE,
      // Derived from the gateway rather than reported as stored: a bulk assignment is only a link
      // the gateway serves, so an instance that later dropped the gateway must report this off
      // however the document was written while it had one.
      isBulkRemoteAssignmentsEnabled: isGatewayEnabled && savedOptions?.isBulkRemoteAssignmentsEnabled !== false,
      isDemo: Boolean(savedOptions?.isDemo),
      isExperimentalFeaturesEnabled: Boolean(savedOptions?.isExperimentalFeaturesEnabled),
      isGatewayEnabled,
      // Non-secret flag so the client can hide email UI when mail is off. The SMTP
      // configuration itself is never exposed here (this is a public route).
      isMailEnabled: isMailEnabled(savedOptions?.mailConfig),
      isSetup: Boolean(savedOptions?.isSetup),
      release: __RELEASE__,
      seriesCompletionAnimation: savedOptions?.seriesCompletionAnimation ?? DEFAULT_SERIES_COMPLETION_ANIMATION,
      tableColorMode: savedOptions?.tableColorMode ?? DEFAULT_TABLE_COLOR_MODE,
      uptime: Math.round(process.uptime())
    } satisfies SetupState;
  }

  async initApp({
    admin,
    dummySubjectCount,
    enableExperimentalFeatures,
    initDemo,
    recordsPerSubject,
    setupToken
  }: $InitAppOptions) {
    const isDev = this.configService.get('NODE_ENV') === 'development';
    const savedOptions = await this.getSavedOptions();
    if (savedOptions?.isSetup && !isDev) {
      throw new ForbiddenException();
    }
    this.assertSetupToken(setupToken);
    await this.resetDatabase();
    await this.createAdmin(admin);
    if (initDemo) {
      await this.demoService.init({
        dummySubjectCount: dummySubjectCount ?? 0,
        recordsPerSubject: recordsPerSubject ?? 0
      });
    }
    await this.setupStateModel.create({
      data: {
        isDemo: initDemo,
        isExperimentalFeaturesEnabled: enableExperimentalFeatures,
        isSetup: true,
        subjectIdentificationSettings: { isNameSavingEnabled: false }
      }
    });
    await this.seedDefaultInstrumentRepo();
    return { success: true };
  }

  async updateState({ branding, ...rest }: $UpdateSetupStateData): Promise<Partial<SetupState>> {
    const setupState = await this.getSavedOptions();
    if (!setupState?.isSetup) {
      throw new ServiceUnavailableException('Cannot update state before setup');
    }
    if (rest.isBulkRemoteAssignmentsEnabled && !this.configService.get('GATEWAY_ENABLED')) {
      throw new ForbiddenException('Cannot enable bulk remote assignments while the gateway is disabled');
    }
    const normalizedBranding = branding ? { resourceLinks: [], sectionsOrder: [], ...branding } : branding;
    await this.setupStateModel.update({
      data: {
        ...rest,
        ...(branding !== undefined ? { branding: { set: normalizedBranding ?? null } } : {})
      },
      where: {
        id: setupState.id
      }
    });
    return this.getState();
  }

  private assertSetupToken(received: string): void {
    const expected = this.configService.get('SETUP_TOKEN');
    if (expected === undefined) {
      throw new ServiceUnavailableException({
        code: 'SETUP_TOKEN_NOT_DEFINED',
        message:
          "SETUP_TOKEN is not defined on the server: add it to the .env file with at least 32 random characters, such as the output of 'openssl rand -hex 32', and start the application again"
      } satisfies SetupTokenRefusal & { message: string });
    }
    if (!isSameSecret(received, expected)) {
      throw new ForbiddenException({
        code: 'SETUP_TOKEN_INCORRECT',
        message: "setupToken must be the value of SETUP_TOKEN in the server's .env file"
      } satisfies SetupTokenRefusal & { message: string });
    }
  }

  private async getSavedOptions() {
    return await this.setupStateModel.findFirst();
  }

  private async resetDatabase(): Promise<void> {
    const result = await this.prismaClient.$runCommandRaw({ dropDatabase: 1 });
    if (!isPlainObject(result) || result.ok !== 1) {
      throw new InternalServerErrorException('Failed to drop database: raw mongodb command returned unexpected value', {
        cause: result
      });
    }
    // MongoDB drops the indexes built at startup along with the collections they are on.
    await ensureDatabaseIndexes(this.prismaClient);
  }

  /**
   * Import the default DNI instrument collection so every fresh installation ships with it. Skipped in
   * tests (which must not reach out to GitHub) and never allowed to fail setup: a network error here
   * just logs and is recoverable — an admin can add the repo manually afterward.
   */
  private async seedDefaultInstrumentRepo(): Promise<void> {
    if (this.configService.get('NODE_ENV') === 'test') {
      return;
    }
    try {
      await this.instrumentReposService.create({ url: DEFAULT_INSTRUMENT_REPO_URL });
      this.loggingService.log(`Imported default instrument repository: ${DEFAULT_INSTRUMENT_REPO_URL}`);
    } catch (err) {
      this.loggingService.error(`Failed to import default instrument repository: ${String(err)}`);
    }
  }
}
