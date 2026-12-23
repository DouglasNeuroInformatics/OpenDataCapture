import { createHash } from 'node:crypto';

import { CryptoService, InjectModel, LoggingService, VirtualizationService } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { bundle } from '@opendatacapture/instrument-bundler';
import {
  getSeriesInstrumentItems,
  isFileInstrument,
  isScalarInstrument,
  isSeriesInstrument
} from '@opendatacapture/instrument-utils';
import type {
  AnyInstrument,
  AnyScalarInstrument,
  ClientInstrumentDetails,
  InstrumentKind,
  InstrumentLanguage,
  InstrumentUIOption,
  Language,
  ScalarInstrumentInternal,
  SeriesInstrument,
  SomeInstrument
} from '@opendatacapture/runtime-core';
import type { WithID } from '@opendatacapture/schemas/core';
import { $AnyInstrument, $CreateInstrumentData } from '@opendatacapture/schemas/instrument';
import type {
  $CreateSeriesInstrumentData,
  $UpdateSeriesInstrumentData,
  CreateSeriesInstrumentResult,
  InstrumentBundleContainer,
  InstrumentInfo,
  ScalarInstrumentBundleContainer,
  ScalarInstrumentInfo,
  SeriesInstrumentInfo,
  SeriesInstrumentOverview
} from '@opendatacapture/schemas/instrument';
import { pick } from 'lodash-es';

import { AuditLogger } from '@/audit/audit.logger';
import { accessibleQuery } from '@/auth/ability.utils';
import type { AppAbility } from '@/auth/auth.types';
import type { EntityOperationOptions } from '@/core/types';

/** The localized "series" tag applied to every generated series instrument. */
const seriesTag = (language: Language): string => (language === 'fr' ? 'Série' : 'Series');
const SERIES_INSTRUMENT_ID_PREFIX = '__V2__';

type InstrumentVirtualizationContext = {
  __resolveImport: (specifier: string) => string;
  instruments: Map<string, WithID<AnyInstrument>>;
};

type StoredInstrumentIdentity = {
  edition: null | number;
  name: null | string;
  seriesDigest: null | string;
};

type InstrumentMetadata = {
  archivedAt: Date | null;
  createdAt: Date;
  seriesGroupId: null | string;
  sourceRepoId: null | string;
  sourceRepoName: null | string;
};

type InstrumentQuery<TKind extends InstrumentKind> = {
  kind?: TKind;
  seriesGroupId?: string;
  subjectId?: string;
};

type InstrumentInfoQuery<TKind extends InstrumentKind> = InstrumentQuery<TKind> & {
  /** whether to include every edition of instruments sharing the same internal name, rather than only the latest (default false) */
  allEditions?: boolean;
};

@Injectable()
export class InstrumentsService implements OnModuleInit {
  constructor(
    @InjectModel('Assignment') private readonly assignmentModel: Model<'Assignment'>,
    @InjectModel('Group') private readonly groupModel: Model<'Group'>,
    @InjectModel('Instrument') private readonly instrumentModel: Model<'Instrument'>,
    @InjectModel('InstrumentRecord') private readonly instrumentRecordModel: Model<'InstrumentRecord'>,
    private readonly auditLogger: AuditLogger,
    private readonly cryptoService: CryptoService,
    private readonly loggingService: LoggingService,
    private readonly virtualizationService: VirtualizationService<InstrumentVirtualizationContext>
  ) {}

  /**
   * The number of instruments the dashboard lists for the group: the latest edition of each, as
   * `findInfo` reports them, narrowed to those the group may administer.
   */
  async count(currentUser: RequestUser, requestedGroupId?: string): Promise<number> {
    const infos = await this.findInfo({}, currentUser, requestedGroupId);
    if (!requestedGroupId) {
      return infos.length;
    }
    const group = await this.groupModel.findFirst({
      select: { accessibleInstrumentIds: true },
      where: { AND: [accessibleQuery(currentUser.ability, 'read', 'Group')], id: requestedGroupId }
    });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${requestedGroupId}`);
    }
    return infos.filter((info) => group.accessibleInstrumentIds.includes(info.id)).length;
  }

  async create(
    { bundle }: $CreateInstrumentData,
    { seriesGroupId }: { seriesGroupId?: string } = {}
  ): Promise<WithID<AnyInstrument>> {
    const result = await this.virtualizationService.eval(bundle);
    if (result.isErr()) {
      this.loggingService.error(result.error);
      throw new UnprocessableEntityException({
        cause: result.error,
        message: 'Failed to interpret instrument bundle'
      });
    }
    const parseResult = await $AnyInstrument.safeParseAsync(result.value);
    if (!parseResult.success) {
      throw new UnprocessableEntityException({
        issues: parseResult.error.issues,
        message: 'Instrument validation failed'
      });
    }
    const instance = parseResult.data;

    const id = this.generateInstrumentId(instance, seriesGroupId);
    // Found by what identifies it rather than by `id`: the id it was stored under was hashed with the
    // SECRET_KEY of the day, so after a key change the same instrument derives a different one.
    const identity = this.getStoredIdentity(instance, seriesGroupId);
    const [storedId] = isScalarInstrument(instance)
      ? await this.findScalarIdsByInternal([instance.internal])
      : [await this.findSeriesIdByDigest(identity.seriesDigest)];
    if (storedId) {
      throw this.instrumentExistsConflict(storedId);
    }

    if (instance.kind === 'SERIES') {
      const result = await this.validateSeriesInstrument(instance, seriesGroupId);
      if (!result.success) {
        throw new UnprocessableEntityException(result.message);
      }
    }

    try {
      await this.instrumentModel.create({
        data: {
          bundle,
          groups: seriesGroupId ? { connect: { id: seriesGroupId } } : undefined,
          id,
          ...identity,
          seriesGroup: seriesGroupId ? { connect: { id: seriesGroupId } } : undefined
        }
      });
    } catch (err) {
      // Two concurrent imports both clear the check above and then one loses the insert on the unique
      // id. Surface that as the same conflict as losing the check, so a caller has one case to handle
      // rather than a driver-specific error that reads as an unrelated failure.
      if (await this.instrumentModel.exists({ id })) {
        throw this.instrumentExistsConflict(id);
      }
      throw err;
    }

    // Only once the edition is stored, so a failed insert leaves no group requiring a missing instrument.
    const [previousEditionId] =
      instance.kind !== 'SERIES' && instance.internal.edition > 1
        ? await this.findScalarIdsByInternal([{ edition: instance.internal.edition - 1, name: instance.internal.name }])
        : [];
    if (previousEditionId) {
      await this.groupModel.updateMany({
        data: {
          accessibleInstrumentIds: {
            push: [id]
          }
        },
        where: {
          accessibleInstrumentIds: {
            has: previousEditionId
          }
        }
      });
      // A group requiring the previous edition at the start of a session requires this one instead.
      // The previous edition stays accessible, so a new edition that is not a form leaves it in place.
      if (instance.kind === 'FORM') {
        await this.groupModel.updateMany({
          data: { settings: { update: { sessionInstrumentId: id } } },
          where: { settings: { is: { sessionInstrumentId: previousEditionId } } }
        });
      }
    }
    return { ...instance, id };
  }

  /**
   * Assemble a new series instrument from existing scalar instruments. The title must be unique among
   * every instrument visible to the target group; the series bundle is generated server-side and run
   * through the same validation/creation path as any other instrument.
   *
   * If another series already contains the exact same ordered sequence of items (regardless of name) and the
   * caller has not opted to proceed, no instrument is created — instead a `duplicate` result is returned
   * with the existing series' title, so the client can ask the user whether they really want a duplicate.
   */
  async createSeries(
    { clientDetails, confirmDuplicate, details, groupId, items, language }: $CreateSeriesInstrumentData,
    currentUser: RequestUser
  ): Promise<CreateSeriesInstrumentResult> {
    const options = { ability: currentUser.ability };
    const group = await this.groupModel.findFirst({
      select: { id: true },
      where: { AND: [accessibleQuery(options.ability, 'update', 'Group')], id: groupId }
    });
    if (!group) {
      throw new NotFoundException(`Failed to find group with ID: ${groupId}`);
    }
    // `min(1)` on the schema still admits whitespace-only titles, which would render as a blank entry
    // in every instrument list. Trim before storing so what is validated is what is persisted.
    const title = this.normalizeTitle(details.title);
    if (await this.isInstrumentTitleTaken(title, groupId, options)) {
      throw new ConflictException('An instrument with the same title already exists');
    }
    if (!confirmDuplicate) {
      const existingTitle = await this.findSeriesTitleWithSameItems(items, groupId, options);
      if (existingTitle !== null) {
        return { existingTitle, outcome: 'duplicate' };
      }
    }
    const source = this.generateSeriesInstrumentSource({
      clientDetails,
      details: { ...details, title },
      items,
      language
    });
    const generatedBundle = await bundle({ inputs: [{ content: source, name: 'index.ts' }], minify: true });
    const created = await this.create({ bundle: generatedBundle }, { seriesGroupId: groupId });
    await this.auditLogger.log('CREATE', 'INSTRUMENT', {
      groupId,
      metadata: { instrumentId: created.id, title: this.describeTitle(title) },
      userId: currentUser.id
    });
    return { instrumentId: created.id, outcome: 'created' };
  }

  /**
   * Delete a series instrument the caller is permitted to remove, detaching it from any group that
   * exposes it. Only series instruments may be deleted: they are on-the-fly bundles of other
   * instruments and never have records of their own (records belong to their constituent members).
   * Scalar instruments are shared platform assets and are never removed through this path.
   */
  async deleteById(id: string, currentUser: RequestUser): Promise<{ id: string }> {
    const instrument = await this.instrumentModel.findFirst({
      where: {
        AND: [accessibleQuery(currentUser.ability, 'delete', 'Instrument')],
        id
      }
    });
    if (!instrument) {
      throw new NotFoundException(`Failed to find instrument with ID: ${id}`);
    }
    const instance = await this.getInstrumentInstance(instrument);
    if (!isSeriesInstrument(instance)) {
      throw new ForbiddenException('Only series instruments can be deleted');
    }
    // A series that has been administered must never be deleted, so its collected data stays
    // interpretable. Records collected through a series are stored under the scalar items'
    // instrumentId with the orchestrating series preserved in seriesInstrumentId, so count on both.
    //
    // Assignments must block deletion too, and regardless of status: `Assignment.instrument` is a
    // required relation, and a remote assignment produces records only once the gateway synchronizer
    // resolves its instrument. Deleting the series first would leave that lookup permanently failing,
    // stranding data the subject has already submitted.
    const [recordCount, assignmentCount] = await Promise.all([
      this.instrumentRecordModel.count({
        where: { OR: [{ instrumentId: id }, { seriesInstrumentId: id }] }
      }),
      this.assignmentModel.count({ where: { instrumentId: id } })
    ]);
    if (recordCount > 0) {
      throw new ForbiddenException(
        `Cannot delete series instrument: ${recordCount} record(s) have already been collected with it`
      );
    }
    if (assignmentCount > 0) {
      // Assignments are kept after completion, so this is permanent rather than something the user can
      // wait out — say so, instead of implying the series frees up once the assignments finish.
      throw new ForbiddenException(
        `Cannot delete series instrument: it has been assigned ${assignmentCount} time(s), and assignments are retained permanently`
      );
    }
    // Mongo does not cascade scalar-list relations, so pull the id from every group that exposes it
    // before removing the instrument itself.
    const groups = await this.groupModel.findMany({
      select: { accessibleInstrumentIds: true, id: true },
      where: { accessibleInstrumentIds: { has: id } }
    });
    await Promise.all(
      groups.map((group) => {
        return this.groupModel.update({
          data: { accessibleInstrumentIds: { set: group.accessibleInstrumentIds.filter((value) => value !== id) } },
          where: { id: group.id }
        });
      })
    );
    await this.instrumentModel.delete({ where: { id } });
    // `getInstrumentInstance` memoizes every instance it evaluates, including the one this method just
    // evaluated to check the kind. Leaving it behind would keep a deleted instrument resident for the
    // lifetime of the process, and would shadow the bundle of any future instrument issued the same id.
    this.virtualizationService.context.instruments.delete(id);
    await this.auditLogger.log('DELETE', 'INSTRUMENT', {
      groupId: instrument.seriesGroupId,
      metadata: { instrumentId: id, title: this.describeTitle(instance.details.title) },
      userId: currentUser.id
    });
    return { id };
  }

  async find<TKind extends InstrumentKind>(
    query: InstrumentQuery<TKind> = {},
    { ability }: EntityOperationOptions = {},
    groupIds?: string[]
  ): Promise<WithID<SomeInstrument<TKind>>[]> {
    // Resolved against InstrumentRecord rather than expressed as a `records: { some: ... }` relation
    // filter. On mongodb prisma compiles that filter into a $lookup which materialises *every* record
    // belonging to an instrument into one array before applying the predicate, and mongodb caps a
    // single document's $lookup output at 100 MiB. A busy instrument therefore fails the whole query
    // outright once it passes that threshold. Querying the child collection is bounded by the
    // subject's own records instead of the instrument's.
    const subjectInstrumentIds = query.subjectId
      ? await this.findInstrumentIdsBySubject(query.subjectId, ability)
      : null;

    let requestedSeriesGroup: undefined | { seriesGroupId: string | { in: string[] } };
    if (query.seriesGroupId) {
      requestedSeriesGroup = { seriesGroupId: query.seriesGroupId };
    } else if (groupIds) {
      requestedSeriesGroup = { seriesGroupId: { in: groupIds } };
    }

    const rows = await this.instrumentModel.findMany({
      select: { id: true },
      where: {
        AND: [
          subjectInstrumentIds ? { id: { in: subjectInstrumentIds } } : {},
          requestedSeriesGroup
            ? { OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }, requestedSeriesGroup] }
            : {},
          accessibleQuery(ability, 'read', 'Instrument')
        ]
      }
    });
    // Scoped by the ids, which the query above already filtered for this caller.
    const instances = await this.findInstancesByIds(rows.map(({ id }) => id));
    if (!query.kind) {
      return instances as WithID<SomeInstrument<TKind>>[];
    }
    return instances.filter((instance) => instance.kind === query.kind) as WithID<SomeInstrument<TKind>>[];
  }

  async findBundleById(
    id: string,
    currentUser?: RequestUser,
    requestedGroupId?: string
  ): Promise<InstrumentBundleContainer> {
    // An administrator belongs to no group, yet previews every group's series from the admin pages, so
    // their bundle lookups are not narrowed to their own groups; `accessibleQuery` still applies.
    const groupIds =
      currentUser && !currentUser.ability.can('manage', 'all')
        ? this.resolveGroupIds(currentUser, requestedGroupId)
        : undefined;
    const instance = await this.findById(id, { ability: currentUser?.ability }, groupIds);
    if (isScalarInstrument(instance)) {
      return {
        bundle: instance.bundle,
        id: instance.id,
        kind: instance.kind
      };
    } else if (isSeriesInstrument(instance)) {
      const items = getSeriesInstrumentItems(instance.content);
      const itemIds = await this.findScalarIdsByInternal(items);
      return {
        bundle: instance.bundle,
        id: instance.id,
        items: await Promise.all(
          items.map(async ({ edition, name }, index) => {
            const itemId = itemIds[index];
            if (!itemId) {
              throw new NotFoundException(`Failed to find instrument '${name}' with edition '${edition}'`);
            }
            return (await this.findBundleById(
              itemId,
              currentUser,
              requestedGroupId
            )) as ScalarInstrumentBundleContainer;
          })
        ),
        kind: 'SERIES'
      };
    }
    throw new InternalServerErrorException(`Unexpected instance kind: ${Reflect.get(instance, 'kind')}`);
  }

  async findById(
    id: string,
    { ability }: EntityOperationOptions = {},
    groupIds?: string[]
  ): Promise<AnyInstrument & { bundle: string; id: string }> {
    const instrument = await this.instrumentModel.findFirst({
      where: {
        AND: [
          accessibleQuery(ability, 'read', 'Instrument'),
          groupIds
            ? {
                OR: [{ seriesGroupId: null }, { seriesGroupId: { isSet: false } }, { seriesGroupId: { in: groupIds } }]
              }
            : {}
        ],
        id
      }
    });
    if (!instrument) {
      throw new NotFoundException(`Failed to find instrument with ID: ${id}`);
    }
    const instance = await this.getInstrumentInstance(instrument);
    return { bundle: instrument.bundle, ...instance };
  }

  async findInfo<TKind extends InstrumentKind>(
    query: InstrumentInfoQuery<TKind>,
    currentUser: RequestUser,
    requestedGroupId?: string
  ): Promise<InstrumentInfo[]> {
    const groupIds = this.resolveGroupIds(currentUser, requestedGroupId);
    return this.findInfoWithinGroups(query, { ability: currentUser.ability }, groupIds);
  }

  /**
   * The stored id of each scalar instrument named, in the order named; `undefined` where none is
   * stored. Unscoped, like `findInstancesByIds`: callers scope what they then read by these ids.
   *
   * A release that re-derived ids stored an edition again under a new id each time SECRET_KEY
   * changed. Of such copies the first stored is the one records and group access were written
   * against, so it is the one returned, and each later copy is logged.
   */
  async findScalarIdsByInternal(internals: ScalarInstrumentInternal[]): Promise<(string | undefined)[]> {
    const stored = await this.instrumentModel.findMany({
      orderBy: { createdAt: 'asc' },
      select: { edition: true, id: true, name: true },
      where: { OR: internals.map(({ edition, name }) => ({ edition, name })) }
    });
    const storedIds = new Map<string, string>();
    for (const { edition, id, name } of stored) {
      const key = `${name}:${edition}`;
      const firstId = storedIds.get(key);
      if (firstId) {
        this.loggingService.error({
          instrumentIds: [firstId, id],
          message: `Instrument '${name}' edition ${edition} is stored more than once; using '${firstId}'`
        });
        continue;
      }
      storedIds.set(key, id);
    }
    return internals.map(({ edition, name }) => storedIds.get(`${name}:${edition}`));
  }

  /**
   * Every series on the instance, whichever group owns it, with that group's name. Unlike `findInfo`,
   * this is not narrowed to the caller's groups: it backs the administrators' overview, and an
   * administrator belongs to no group, so the narrowing would hide every owned series from them.
   */
  async findSeriesOverview({ ability }: EntityOperationOptions = {}): Promise<SeriesInstrumentOverview[]> {
    const infos = await this.findInfoWithinGroups({ kind: 'SERIES' }, { ability });
    const seriesInfos = infos.filter((info): info is SeriesInstrumentInfo => info.kind === 'SERIES');
    const ownerIds = [...new Set(seriesInfos.flatMap((info) => (info.seriesGroupId ? [info.seriesGroupId] : [])))];
    const groups = await this.groupModel.findMany({
      select: { id: true, name: true },
      where: { AND: [accessibleQuery(ability, 'read', 'Group')], id: { in: ownerIds } }
    });
    const groupsById = new Map(groups.map((group) => [group.id, group]));
    return seriesInfos.map((info) => ({
      ...info,
      seriesGroup: info.seriesGroupId ? (groupsById.get(info.seriesGroupId) ?? null) : null
    }));
  }

  /**
   * Which of the given instruments cannot be assigned remotely: an archived series, a file
   * instrument, whose uploads the gateway has no way to deliver, and a series with a file item, which
   * the series renderer cannot show either. An unknown id is skipped, so the caller's own rule decides
   * it. Unscoped by the caller's ability: it only narrows ids the caller already named, and every
   * other check on them is made separately.
   */
  async findUnassignableIds(ids: string[]): Promise<string[]> {
    const instruments = await this.instrumentModel.findMany({
      select: { archivedAt: true, id: true },
      where: { id: { in: ids } }
    });
    const archivedIds = instruments.filter(({ archivedAt }) => archivedAt).map(({ id }) => id);
    const instances = await this.findInstancesByIds(
      instruments.filter(({ archivedAt }) => !archivedAt).map(({ id }) => id)
    );
    const collectingFiles = await Promise.all(instances.map((instance) => this.collectsFiles(instance)));
    return [...archivedIds, ...instances.filter((_, index) => collectingFiles[index]).map(({ id }) => id)];
  }

  generateInstrumentId(instrument: AnyInstrument, seriesGroupId?: string) {
    if (isScalarInstrument(instrument)) {
      return this.generateScalarInstrumentId(instrument);
    }
    return this.generateSeriesInstrumentId(instrument, seriesGroupId);
  }

  generateScalarInstrumentId({ internal: { edition, name } }: Pick<AnyScalarInstrument, 'internal'>) {
    return this.cryptoService.hash(`${name}-${edition}`);
  }

  generateSeriesInstrumentId(instrument: SeriesInstrument, seriesGroupId?: string) {
    return `${SERIES_INSTRUMENT_ID_PREFIX}${this.cryptoService.hash(this.getSeriesIdentitySource(instrument, seriesGroupId))}`;
  }

  async getInstrumentInstance(instrument: Pick<InstrumentBundleContainer, 'bundle' | 'id'>) {
    let instance = this.virtualizationService.context.instruments.get(instrument.id);
    if (!instance) {
      const result = await this.virtualizationService.eval(instrument.bundle);
      if (result.isErr()) {
        throw new InternalServerErrorException('Failed to evaluate instrument', {
          cause: result.error
        });
      }
      instance = { ...(result.value as AnyInstrument), id: instrument.id };
      this.virtualizationService.context.instruments.set(instrument.id, instance);
    }
    return instance;
  }

  async list<TKind extends InstrumentKind>(query: InstrumentQuery<TKind>, currentUser: RequestUser) {
    return this.find(query, { ability: currentUser.ability }, this.resolveGroupIds(currentUser)).then((arr) => {
      return arr.map((instrument) => ({
        id: instrument.id,
        internal: instrument.internal,
        title: instrument.details.title
      }));
    });
  }

  /**
   * Store the identity of every instrument stored before those fields existed, so that
   * `findScalarIdsByInternal` and `create` find it. Two API processes starting against one database
   * write the same values, so neither can undo the other.
   */
  async onModuleInit() {
    const unlabelled = await this.instrumentModel.findMany({
      select: { bundle: true, id: true, seriesGroupId: true },
      where: { name: { isSet: false } }
    });
    for (const { seriesGroupId, ...instrument } of unlabelled) {
      try {
        const instance = await this.getInstrumentInstance(instrument);
        await this.instrumentModel.update({
          data: this.getStoredIdentity(instance, seriesGroupId ?? undefined),
          where: { id: instrument.id }
        });
      } catch (err) {
        // One bundle that no longer evaluates must not stop the API starting. Unlabelled, it is the one
        // instrument a series or a later edition cannot find, which names it when that is tried.
        this.loggingService.error({ cause: err, instrumentId: instrument.id, message: 'Failed to label instrument' });
      }
    }
  }

  /**
   * Retire a series from new sessions and assignments, or return it to service. Already-collected
   * records and outstanding assignments are deliberately left alone, so archiving loses no data and
   * is fully reversible. Setting the state it already has changes nothing and is not audited.
   */
  async updateSeriesArchive(
    id: string,
    { isArchived }: $UpdateSeriesInstrumentData,
    currentUser: RequestUser
  ): Promise<{ archivedAt: Date | null; id: string }> {
    const instrument = await this.instrumentModel.findFirst({
      where: { AND: [accessibleQuery(currentUser.ability, 'update', 'Instrument')], id }
    });
    if (!instrument) {
      throw new NotFoundException(`Failed to find instrument with ID: ${id}`);
    }
    const instance = await this.getInstrumentInstance(instrument);
    if (!isSeriesInstrument(instance)) {
      throw new ForbiddenException('Only series instruments can be archived');
    }
    if (Boolean(instrument.archivedAt) === isArchived) {
      return { archivedAt: instrument.archivedAt, id };
    }
    const updated = await this.instrumentModel.update({
      data: { archivedAt: isArchived ? new Date() : null },
      where: { id }
    });
    await this.auditLogger.log(isArchived ? 'ARCHIVE' : 'UNARCHIVE', 'INSTRUMENT', {
      groupId: instrument.seriesGroupId,
      metadata: { instrumentId: id, title: this.describeTitle(instance.details.title) },
      userId: currentUser.id
    });
    return { archivedAt: updated.archivedAt, id };
  }

  /**
   * Map of instrument id -> the stored columns `findInfo` reports but cannot read off an evaluated
   * instance: repository provenance, the owning group of a generated series, and when it was stored.
   * Scoped to the requested ids and selecting only those fields, so it never loads full instrument
   * records (notably the large `bundle`).
   */
  private async buildInstrumentMetadataMap(ids: string[]): Promise<Map<string, InstrumentMetadata>> {
    const map = new Map<string, InstrumentMetadata>();
    if (ids.length === 0) {
      return map;
    }
    const instruments = await this.instrumentModel.findMany({
      select: {
        archivedAt: true,
        createdAt: true,
        id: true,
        seriesGroupId: true,
        sourceRepoId: true,
        sourceRepoName: true
      },
      where: { id: { in: ids } }
    });
    for (const inst of instruments) {
      map.set(inst.id, {
        archivedAt: inst.archivedAt,
        createdAt: inst.createdAt,
        seriesGroupId: inst.seriesGroupId,
        sourceRepoId: inst.sourceRepoId,
        sourceRepoName: inst.sourceRepoName
      });
    }
    return map;
  }

  /** The localized `tags` for a series, matching the shape (unilingual vs multilingual) of `language`. */
  private buildSeriesTags(language: InstrumentLanguage): InstrumentUIOption<InstrumentLanguage, string[]> {
    if (typeof language === 'string') {
      return [seriesTag(language)];
    }
    return Object.fromEntries(language.map((lang) => [lang, [seriesTag(lang)]])) as InstrumentUIOption<
      InstrumentLanguage,
      string[]
    >;
  }

  /**
   * A series bundle does not say what kind its items are, so each item is evaluated. An item that
   * no longer exists is left to `findBundleById`, which refuses it when the assignment is sent.
   */
  private async collectsFiles(instance: AnyInstrument): Promise<boolean> {
    if (!isSeriesInstrument(instance)) {
      return isFileInstrument(instance);
    }
    const itemIds = await this.findScalarIdsByInternal(getSeriesInstrumentItems(instance.content));
    return (await this.findInstancesByIds(itemIds.filter((id) => id !== undefined))).some(isFileInstrument);
  }

  /**
   * The single source of this message. `InstrumentReposService.importInstrumentFromDir` reads the id
   * back out of it to associate an already-stored instrument with the repository that provides it, so
   * the id must stay quoted and the two throw sites must stay identical.
   */
  /** Audit metadata holds plain strings, so a multilingual title is recorded in English when it has one. */
  private describeTitle(title: SeriesInstrument['details']['title']): string {
    if (typeof title === 'string') {
      return title;
    }
    return title.en ?? Object.values(title).join(' / ');
  }

  private async findInfoWithinGroups<TKind extends InstrumentKind>(
    { allEditions = false, ...query }: InstrumentInfoQuery<TKind>,
    options: EntityOperationOptions,
    groupIds?: string[]
  ): Promise<InstrumentInfo[]> {
    const instances = await this.find(query, options, groupIds);

    const metadataMap = await this.buildInstrumentMetadataMap(instances.map((instance) => instance.id));
    // Series resolve their `seriesItems` against the scalar instruments they reference. A `kind` filter can
    // exclude those scalars from `instances`, so when the result set contains series we build the lookup
    // from the full instrument set instead — otherwise a series' items would resolve to nothing.
    const scalarSource =
      query.kind && instances.some(isSeriesInstrument) ? await this.find({}, options, groupIds) : instances;
    const scalarInstrumentIds = new Map(
      scalarSource.flatMap((instance) => {
        return isScalarInstrument(instance) && instance.internal
          ? [[`${instance.internal.name}:${instance.internal.edition}`, instance.id] as const]
          : [];
      })
    );

    const results = new Map<string, InstrumentInfo>();
    for (const instance of instances) {
      const metadata = metadataMap.get(instance.id);
      const base = {
        ...pick(instance, ['__runtimeVersion', 'clientDetails', 'details', 'id', 'language', 'tags']),
        createdAt: metadata?.createdAt ?? null
      };
      // Expose the source repo id whenever the instrument came from a repo (so it can be filtered per
      // group). The name may be null for legacy instruments imported before names were stored; the
      // client still treats those as repo-sourced via their id.
      const sourceRepo = metadata?.sourceRepoId
        ? { id: metadata.sourceRepoId, name: metadata.sourceRepoName ?? null }
        : null;

      if (isSeriesInstrument(instance)) {
        const seriesItems: { id: string }[] = [];
        for (const { edition, name } of getSeriesInstrumentItems(instance.content)) {
          const itemId = scalarInstrumentIds.get(`${name}:${edition}`);
          if (!itemId) {
            // Callers use `seriesItems` to grant a group access to a series' constituent instruments,
            // so a silently dropped item becomes a failure part-way through administering the series.
            this.loggingService.error({
              message: `Cannot resolve item '${name}' (edition ${edition}) of series instrument '${instance.id}'`,
              seriesInstrumentId: instance.id
            });
            continue;
          }
          seriesItems.push({ id: itemId });
        }
        const info: SeriesInstrumentInfo = {
          ...base,
          archivedAt: metadata?.archivedAt ?? null,
          kind: 'SERIES',
          seriesGroupId: metadata?.seriesGroupId ?? null,
          seriesItems,
          sourceRepo
        };
        results.set(info.id, info);
        continue;
      }

      const info: ScalarInstrumentInfo = {
        ...base,
        internal: instance.internal,
        kind: instance.kind,
        sourceRepo
      };
      if (allEditions) {
        results.set(info.id, info);
      } else {
        const currentEntry = results.get(info.internal.name);
        if (!currentEntry || !('internal' in currentEntry) || info.internal.edition > currentEntry.internal.edition) {
          results.set(info.internal.name, info);
        }
      }
    }
    return Array.from(results.values());
  }

  /**
   * Reads the bundle only of an instrument not yet evaluated. Unscoped: callers pass ids they have
   * already scoped or that the caller named.
   */
  private async findInstancesByIds(ids: string[]) {
    const cache = this.virtualizationService.context.instruments;
    const uncachedIds = ids.filter((id) => !cache.has(id));
    if (uncachedIds.length > 0) {
      const uncached = await this.instrumentModel.findMany({
        select: { bundle: true, id: true },
        where: { id: { in: uncachedIds } }
      });
      await Promise.all(uncached.map((instrument) => this.getInstrumentInstance(instrument)));
    }
    // An id with no stored row, such as one deleted since it was read, has no instance either.
    return ids.flatMap((id) => cache.get(id) ?? []);
  }

  /**
   * The ids of the instruments the subject has at least one record for.
   *
   * Scoped to the records the caller may read, so the filter cannot be resolved from records outside
   * their groups — the ids feed straight into the instrument query, so an unscoped lookup would
   * disclose which instruments a subject has been administered elsewhere.
   */
  private async findInstrumentIdsBySubject(subjectId: string, ability?: AppAbility): Promise<string[]> {
    // `accessibleQuery` throws rather than returning a restrictive filter when the ability holds no
    // rule for the subject at all, and a STANDARD user holds `create` but not `read` on
    // InstrumentRecord. This route is gated on `read Instrument`, which they do hold, so they reach
    // here; no readable records means no instruments qualify.
    if (ability && !ability.can('read', 'InstrumentRecord')) {
      return [];
    }
    const records = await this.instrumentRecordModel.findMany({
      distinct: ['instrumentId'],
      select: { instrumentId: true },
      where: { AND: [accessibleQuery(ability, 'read', 'InstrumentRecord'), { subjectId }] }
    });
    return records.map((record) => record.instrumentId);
  }

  /**
   * The title of an existing series instrument that contains the exact same ordered sequence of items as
   * `items`, or `null` when none exists. Used to warn before creating a redundant series.
   * The title is returned in its stored (possibly multilingual) form so the client can localize it.
   */
  /** The first stored series with this digest, by the same reasoning as `findScalarIdsByInternal`. */
  private async findSeriesIdByDigest(seriesDigest: null | string): Promise<string | undefined> {
    const stored = await this.instrumentModel.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
      where: { seriesDigest }
    });
    return stored?.id;
  }

  private async findSeriesTitleWithSameItems(
    items: ScalarInstrumentInternal[],
    seriesGroupId: string,
    { ability }: EntityOperationOptions = {}
  ): Promise<NonNullable<ClientInstrumentDetails['title']> | null> {
    const targetKey = this.getSeriesItemSequenceKey(items);
    const seriesInstances = await this.find({ kind: 'SERIES', seriesGroupId }, { ability });
    for (const series of seriesInstances) {
      if (!isSeriesInstrument(series)) {
        continue;
      }
      if (this.getSeriesItemSequenceKey(getSeriesInstrumentItems(series.content)) === targetKey) {
        return series.details.title;
      }
    }
    return null;
  }

  /**
   * Generate the TypeScript source for an on-the-fly series instrument. The definition is plain
   * JSON-serializable data, so it is emitted as a single default export with no runtime imports. The
   * multilingual details/instructions and the language(s) are taken verbatim from the caller — nothing
   * is hardcoded — so the series is stored exactly as it was authored.
   */
  private generateSeriesInstrumentSource({
    clientDetails,
    details,
    items,
    language
  }: Pick<$CreateSeriesInstrumentData, 'clientDetails' | 'details' | 'items' | 'language'>): string {
    // A series is a `SeriesInstrument` minus the server-computed `id`; typing it explicitly keeps this
    // in sync with the schema so a change to the instrument shape fails to compile here.
    const definition: Omit<SeriesInstrument, 'id'> = {
      __runtimeVersion: 1,
      ...(clientDetails?.instructions ? { clientDetails: { instructions: clientDetails.instructions } } : {}),
      content: {
        items: items.map(({ edition, name }) => ({ edition, name }))
      },
      details: {
        description: details.description ?? details.title,
        license: 'UNLICENSED',
        title: details.title
      },
      kind: 'SERIES',
      language,
      tags: this.buildSeriesTags(language)
    };
    return `export default ${JSON.stringify(definition)};`;
  }

  /**
   * A stable key identifying the ordered sequence of scalar instruments in a series.
   */
  /** What a series' id and digest are both hashed from: the same series in the same group, under one title. */
  private getSeriesIdentitySource(instrument: SeriesInstrument, seriesGroupId?: string): string {
    return JSON.stringify({ content: instrument.content, seriesGroupId, title: instrument.details.title });
  }

  private getSeriesItemSequenceKey(items: ScalarInstrumentInternal[]): string {
    return JSON.stringify(items.map(({ edition, name }) => ({ edition, name })));
  }

  /**
   * What finds a stored instrument without re-deriving its id. A series stores a null name, so
   * `onModuleInit` reads it as labelled and never evaluates it again.
   */
  private getStoredIdentity(instance: AnyInstrument, seriesGroupId?: string): StoredInstrumentIdentity {
    if (isScalarInstrument(instance)) {
      return { ...pick(instance.internal, ['edition', 'name']), seriesDigest: null };
    }
    const seriesDigest = createHash('sha256')
      .update(this.getSeriesIdentitySource(instance, seriesGroupId))
      .digest('hex');
    return { edition: null, name: null, seriesDigest };
  }

  private instrumentExistsConflict(id: string): ConflictException {
    return new ConflictException(`Instrument with ID '${id}' already exists!`);
  }

  /**
   * Whether an instrument visible to the target group already uses the given title (case-insensitive,
   * across every language it is defined in). Used to enforce that newly-created series have a unique,
   * recognizable name within their group.
   */
  private async isInstrumentTitleTaken(
    title: NonNullable<ClientInstrumentDetails['title']>,
    seriesGroupId: string,
    options: EntityOperationOptions
  ): Promise<boolean> {
    const normalize = (value: string) => value.trim().toLowerCase();
    const candidates = new Set(this.titleValues(title).map(normalize));
    const instances = await this.find({ seriesGroupId }, options);
    return instances.some((instance) => {
      return this.titleValues(instance.details.title).some((value) => candidates.has(normalize(value)));
    });
  }

  /**
   * Trim every language value of a (possibly multilingual) title, rejecting one that is blank in any
   * language it claims to define.
   */
  private normalizeTitle(
    title: NonNullable<ClientInstrumentDetails['title']>
  ): NonNullable<ClientInstrumentDetails['title']> {
    if (typeof title === 'string') {
      const trimmed = title.trim();
      if (!trimmed) {
        throw new UnprocessableEntityException('Instrument title cannot be blank');
      }
      return trimmed;
    }
    return Object.fromEntries(
      Object.entries(title).map(([language, value]) => {
        const trimmed = value.trim();
        if (!trimmed) {
          throw new UnprocessableEntityException(`Instrument title cannot be blank for language '${language}'`);
        }
        return [language, trimmed];
      })
    ) as NonNullable<ClientInstrumentDetails['title']>;
  }

  private resolveGroupIds(currentUser: RequestUser, requestedGroupId?: string): string[] {
    if (!requestedGroupId) {
      return currentUser.groups.map(({ id }) => id);
    }
    if (!currentUser.ability.can('manage', 'all') && !currentUser.groups.some(({ id }) => id === requestedGroupId)) {
      throw new ForbiddenException(`Cannot access instruments for group with ID: ${requestedGroupId}`);
    }
    return [requestedGroupId];
  }

  /** The individual language values of a (possibly multilingual) title. */
  private titleValues(title: InstrumentUIOption<InstrumentLanguage, string>): string[] {
    return typeof title === 'string' ? [title] : Object.values(title);
  }

  /**
   * Resolve a series' items to stored instruments, rejecting the series if any is missing.
   *
   * When the series belongs to a group, its items are additionally restricted to the instruments that
   * group may administer. Items are named by internal name + edition, which the caller controls
   * entirely, and `findInfo` reports the resolved ids back as `seriesItems` — which the manage page
   * then writes into the group's accessible list. Without this check a manager could name an
   * instrument from a repository their group was never assigned and have the series carry it in,
   * defeating the opt-in that `GroupsService` enforces when a group is created.
   *
   * The rule mirrors the visibility test the manage page applies client-side: not sourced from a repo,
   * sourced from a repo currently assigned to the group, or already accessible to it — the last so a
   * selection survives its repository later being unassigned.
   *
   * "Not sourced from a repo" needs the `isSet` fallback: `create` never writes `sourceRepoId`, so on
   * a manually uploaded instrument the key is absent rather than null, and prisma compiles a `null`
   * filter into a comparison that also requires the field to be present. Without it every uploaded
   * instrument reads as missing, and a group with no assigned repository can assemble no series at all.
   */
  private async validateSeriesInstrument(instrument: SeriesInstrument, seriesGroupId?: string) {
    const items = getSeriesInstrumentItems(instrument.content);
    if (items.length < 2) {
      return { message: 'Series instrument must include at least two items', success: false };
    }
    const itemIds = await this.findScalarIdsByInternal(items);
    const group = seriesGroupId
      ? await this.groupModel.findFirst({
          select: { accessibleInstrumentIds: true, instrumentRepoIds: true },
          where: { id: seriesGroupId }
        })
      : null;
    const found = await this.instrumentModel.findMany({
      select: { id: true },
      where: {
        AND: [
          group
            ? {
                OR: [
                  { sourceRepoId: null },
                  { sourceRepoId: { isSet: false } },
                  { sourceRepoId: { in: group.instrumentRepoIds ?? [] } },
                  { id: { in: group.accessibleInstrumentIds ?? [] } }
                ]
              }
            : {}
        ],
        id: { in: itemIds.filter((id) => id !== undefined) }
      }
    });
    const foundIds = new Set(found.map(({ id }) => id));
    const missingIndex = itemIds.findIndex((id) => id === undefined || !foundIds.has(id));
    if (missingIndex !== -1) {
      const { edition, name } = items[missingIndex]!;
      return {
        message: `Cannot find instrument '${name}' with edition '${edition}'`,
        success: false
      };
    }
    return { success: true };
  }
}

export type { InstrumentVirtualizationContext };
