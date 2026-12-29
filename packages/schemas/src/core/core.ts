import type { Ability, RawRuleOf } from '@casl/ability';
import { licenses } from '@opendatacapture/licenses';
import type { LicenseIdentifier } from '@opendatacapture/licenses';
import type { Language as InstrumentAuthoringLanguage, Json, JsonLiteral } from '@opendatacapture/runtime-core';
import type { Simplify } from 'type-fest';
import { z } from 'zod/v4';

const $JsonLiteral: z.ZodType<JsonLiteral> = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** Time zones named by their rules, which Chromium can report, by a city that keeps them. Safari knows only the city. */
const CITIES_BY_RULE_NAME = new Map([
  ['CST6CDT', 'America/Chicago'],
  ['EST5EDT', 'America/New_York'],
  ['MST7MDT', 'America/Denver'],
  ['PST8PDT', 'America/Los_Angeles']
]);

export const DEFAULT_GROUP_NAME = 'root';

export type AppAction = z.infer<typeof $AppAction>;
export const $AppAction = z.enum(['create', 'delete', 'manage', 'read', 'update']);

export type AppSubjectName = z.infer<typeof $AppSubjectName>;
export const $AppSubjectName = z.enum([
  'all',
  'Assignment',
  'Group',
  'Instrument',
  'InstrumentRecord',
  'InstrumentRepo',
  'Session',
  'Subject',
  'User'
]);

/**
 * The subjects a per-user permission may be confined to one group on. `all` is excluded because a
 * condition on it would be applied to every model, each of which names its group field differently.
 * `Instrument` is excluded because instruments are shared platform assets with no single owning
 * group. The api maps each of these to that model's group field, and is typed over this list so a
 * subject added here fails to compile there until its field is named.
 */
export type GroupScopableSubjectName = z.infer<typeof $GroupScopableSubjectName>;
export const $GroupScopableSubjectName = $AppSubjectName.exclude(['all', 'Instrument']);

export const isGroupScopableSubject = (subject: AppSubjectName): subject is GroupScopableSubjectName => {
  return $GroupScopableSubjectName.safeParse(subject).success;
};

export type BaseAppAbility = Ability<[AppAction, AppSubjectName]>;

export type UserPermission = z.infer<typeof $UserPermission>;
export const $UserPermission = z
  .object({
    action: $AppAction,
    /**
     * The group the grant is confined to, or null for every group. Nullable but never optional: an
     * omitted scope is rejected, rather than read as a silent instance-wide grant.
     */
    groupId: z.string().nullable(),
    subject: $AppSubjectName
  })
  .check((ctx) => {
    if (ctx.value.groupId !== null && !isGroupScopableSubject(ctx.value.subject)) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value.groupId,
        message: 'This resource cannot be scoped to a group',
        path: ['groupId']
      });
    }
  }) satisfies z.ZodType<RawRuleOf<BaseAppAbility>>;

export type Permissions = z.infer<typeof $Permissions>;
export const $Permissions = z.array($UserPermission);

/**
 * Whether a per-user permission can reach anything. Every route that writes a user is admin-only in
 * `apps/api`, so a grant of any `User` action but `read` does nothing. A rule stored before this
 * existed still parses through {@link $UserPermission}; only a new grant is refused.
 */
export const isGrantablePermission = ({ action, subject }: Pick<UserPermission, 'action' | 'subject'>): boolean => {
  return subject !== 'User' || action === 'read';
};

/**
 * Every language the interface may be displayed in, in the order they are offered to a user.
 * This is the source the frontends derive from: `packages/react-core/src/types.ts` enables
 * exactly these in libui, so a language added here is offered by `apps/web` and `apps/gateway`
 * without any further edit.
 *
 * Narrower than the set an *instrument* may be authored in — see {@link $InstrumentAuthoringLanguage}.
 */
export const LANGUAGES = ['en', 'es', 'fr'] as const;

export type Language = (typeof LANGUAGES)[number];
export const $Language = z.enum(LANGUAGES);

/**
 * The languages an instrument may be authored in. `@opendatacapture/runtime-core` owns this set,
 * and it is deliberately not {@link LANGUAGES}: an interface language is something a user reads
 * the application in, whereas this is a language clinical content exists in. A user reading the
 * interface in a language no instrument offers is served that instrument in the language it was
 * written in — see `translateInstrument` in `@opendatacapture/instrument-utils`.
 */
export const $InstrumentAuthoringLanguage: z.ZodType<InstrumentAuthoringLanguage> = z.enum(['en', 'fr']);

/**
 * The language to tag content a user is authoring right now, given the language they are reading
 * the interface in. Content typed by a user whose interface language instruments do not support is
 * recorded as English rather than rejected — the alternative is refusing to let them author at all.
 *
 * This is the one place that policy is decided; widening the authoring languages retires it.
 */
export const toInstrumentAuthoringLanguage = (language: Language): InstrumentAuthoringLanguage => {
  const authoring = $InstrumentAuthoringLanguage.safeParse(language);
  return authoring.success ? authoring.data : 'en';
};

/**
 * The languages an instance offers its users, as a non-empty subset of {@link LANGUAGES}. Empty is
 * rejected rather than treated as "all": an instance with no language is one whose every user
 * loses the ability to read it, and no admin can undo that through the UI.
 *
 * A tuple rather than `z.array().nonempty()` because only the tuple carries the guarantee into the
 * type — consumers read `activeLanguages[0]` as the fallback language with no assertion.
 */
export type ActiveLanguages = z.infer<typeof $ActiveLanguages>;
export const $ActiveLanguages = z.tuple([$Language], $Language);

/** The languages an instance offers before an admin has chosen, and the fallback for one saved before this setting existed. */
export const DEFAULT_ACTIVE_LANGUAGES: ActiveLanguages = ['en', 'fr'];

/**
 * The language a reader should end up in, given the set their instance offers. A reader on a
 * language that has since been deactivated falls back to the first active one — the toggle no
 * longer lists theirs, so leaving them on it strands them with no way out.
 *
 * This is the one place that policy is decided; both the moment it is applied — before the app
 * renders, and again whenever an admin changes the set mid-session — resolve through here.
 */
export const resolveActiveLanguage = (language: Language, activeLanguages: ActiveLanguages): Language => {
  return activeLanguages.includes(language) ? language : activeLanguages[0];
};

/**
 * A string authored in each of the application's languages. Every field is nullish so content
 * may target a single language, and nullish rather than optional to match Prisma's
 * null-for-absent convention.
 *
 * The `satisfies` is what keeps this in step with {@link Language}: the shape must name every
 * language, so adding one to `Language` fails to compile until it is added here too.
 */
export type LocalizedString = z.infer<typeof $LocalizedString>;
export const $LocalizedString = z.object({
  en: z.string().nullish(),
  es: z.string().nullish(),
  fr: z.string().nullish()
} satisfies { [L in Language]: z.ZodType<null | string | undefined> });

/**
 * A {@link $LocalizedString} with at least one non-blank entry, for content a reader must
 * actually see — an email subject or body that renders as nothing is a broken message, not a
 * translation choice.
 */
export const $AuthoredLocalizedString = $LocalizedString.refine(
  (localized) => Object.values(localized).some((entry) => typeof entry === 'string' && entry.trim().length > 0),
  'At least one language must have content'
);

/**
 * A point in time as it crosses a tier boundary: a `Date`, or the ISO 8601 date-time string that
 * `JSON.stringify` makes of one (`2025-01-31T14:30:00.000Z`, or with a UTC offset). The string is
 * converted to a `Date`; every other input — `''`, `null`, a number, a date without a time — is
 * rejected rather than read as some other moment.
 */
export const $DateLike = z.union([z.date(), z.iso.datetime({ offset: true }).transform((value) => new Date(value))]);

/**
 * The name of a time zone in the IANA database: an area with a location, such as `America/Toronto`, or
 * `UTC`. A browser that can tell its time zone reports one of these, or one named by its rules, which is
 * read as its city. An abbreviation is refused, because `BST` is the time of both London and Dhaka. The
 * location is not looked up, because a browser may know zones created since this runtime was released.
 */
export const $TimeZone = z
  .string()
  .regex(
    /^(?!Etc\/Unknown$)(?:GMT|UTC|CST6CDT|EST5EDT|MST7MDT|PST8PDT|(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Brazil|Canada|Chile|Etc|Europe|Indian|Mexico|Pacific|US)\/[\w+/-]+)$/
  )
  .transform((name) => CITIES_BY_RULE_NAME.get(name) ?? name);

/** The time zone to show a date in: the one named, or UTC when there is none or this runtime does not know it. */
export const resolveTimeZone = (name: null | string | undefined): string => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name ?? 'UTC' }).resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
};

/**
 * Whether a date is too late to be when data was collected. The day of tolerance is for a date given
 * without a time, which is midnight UTC: east of UTC, today's is up to 14 hours from now.
 */
export const isFutureCollectionDate = (date: Date): boolean => date.getTime() > Date.now() + 86_400_000;

/**
 * When a client says data was collected. Only what is about to be stored is held to it: a stored date
 * is read through {@link $DateLike}, so one saved before this rule still loads.
 */
export const $CollectionDate = $DateLike.refine((date) => !isFutureCollectionDate(date), 'Must not be in the future');

/** The 24 hexadecimal characters of a MongoDB ObjectID, the only value Prisma accepts for an `@db.ObjectId` field. */
export const $ObjectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid ObjectID');

export const $BaseModel = z.object({
  createdAt: $DateLike,
  id: z.string(),
  updatedAt: $DateLike
});

export const $Json: z.ZodType<Json> = z.lazy(() => {
  return z.union([$JsonLiteral, z.array($Json), z.record(z.string(), $Json)]);
});

export const $LicenseIdentifier = z
  .string()
  .refine((arg) => licenses.has(arg as LicenseIdentifier)) as z.ZodType<LicenseIdentifier>;

export type WithID<T extends { [key: string]: any }> = Simplify<T & { id: string }>;

/**
 * The celebration drawn for a subject who has just finished a series instrument. `none` draws
 * nothing at all, for studies where a celebration would land badly on the participant in front of
 * it. Shared by the instance-wide setting, a group's override of it, and the renderer that draws it.
 */
export type SeriesCompletionAnimation = z.infer<typeof $SeriesCompletionAnimation>;
export const $SeriesCompletionAnimation = z.enum(['confetti', 'fireworks', 'balloons', 'ripple', 'stars', 'none']);

/** What is drawn where neither the instance nor the group has chosen. */
export const DEFAULT_SERIES_COMPLETION_ANIMATION = 'confetti' satisfies SeriesCompletionAnimation;

export const $RegexString = z.string().refine(
  (arg) => {
    try {
      new RegExp(arg);
    } catch {
      return false;
    }
    return true;
  },
  { message: 'Invalid regular expression' }
);

export type { InstrumentAuthoringLanguage, Json };
