import { z } from 'zod/v4';

import { $ActiveLanguages, $SeriesCompletionAnimation, DEFAULT_SERIES_COMPLETION_ANIMATION } from '../core/core.js';
import { $BaseUserData } from '../user/user.js';

import type { Language } from '../core/core.js';

// ── Internal helpers (must precede all exports for import/exports-last) ───────

const $ReleaseVersion = z.string().regex(/^[0-9]+\.[0-9]+\.[0-9]+$/);

const $DevelopmentReleaseInfo = z.object({
  branch: z.string().min(1),
  buildTime: z.number(),
  commit: z.string().min(1),
  type: z.enum(['development', 'test']),
  version: $ReleaseVersion
});

const $ProductionReleaseInfo = z.object({
  buildTime: z.number(),
  type: z.literal('production'),
  version: $ReleaseVersion
});

const $ReleaseInfo = z.discriminatedUnion('type', [$DevelopmentReleaseInfo, $ProductionReleaseInfo]);

/** The curated gradient themes available for the login page background. */
const LOGIN_THEMES = ['slate', 'ocean', 'sunset', 'forest', 'violet', 'rose', 'midnight', 'custom'] as const;

/** Preset logo sizes (plus `custom` for an explicit width × height). */
const LOGO_SIZES = ['small', 'medium', 'large', 'xlarge', 'custom'] as const;

/** Horizontal alignment of the logo within the branding panel. */
const LOGO_ALIGNMENTS = ['left', 'center', 'right'] as const;

/** Vertical alignment of the content stack within the branding panel. */
const PANEL_VERTICAL_ALIGNMENTS = ['top', 'center', 'bottom'] as const;

/** Which logo slot is active: an uploaded image (`customLogoSrc`) or an external URL (`customLogoUrl`). */
const LOGO_SOURCES = ['upload', 'url'] as const;

/** Independently orderable content sections in the login branding panel. */
const PANEL_SECTIONS = ['logo', 'name', 'tagline', 'details', 'resources'] as const;

const $HexColor = z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Must be a valid hex color (e.g. #0ea5e9)');

/**
 * A piece of branding text, in each language the interface may be displayed in. The `satisfies`
 * keeps it in step with {@link Language}: a language added there fails to compile until it is
 * offered here too, so branding can never silently render blank in a language the instance offers.
 */
const $BrandingText = z.object({
  en: z.string().max(300).nullish(),
  es: z.string().max(300).nullish(),
  fr: z.string().max(300).nullish()
} satisfies { [L in Language]: z.ZodType<null | string | undefined> });

/**
 * Resource-link hrefs render into `<a href>` on the login page, so they must be
 * restricted to http(s) here (the server-side gate) — otherwise a crafted value
 * like `javascript:` or `data:` would be a script-injection vector. The pattern
 * also requires a dotted host (e.g. example.com) and mirrors the client form's.
 */
const RESOURCE_LINK_URL_PATTERN = /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/;

/**
 * Both logo fields render into `<img src>`, so — like resource-link hrefs — they
 * must be restricted here to values that can only ever load an image; otherwise a
 * crafted `javascript:` or `data:text/html` value would be a script-injection
 * vector. An uploaded logo is a base64 data URI of some image type, while
 * `customLogoSrc` may also hold an http(s) URL for logos saved before
 * `customLogoUrl` existed (see `logoSource`).
 *
 * Any `image/*` subtype is allowed rather than just the four the editor offers:
 * this schema also gates reads, where a rejected value drops the whole branding
 * config, so it must stay permissive enough for images saved by earlier versions.
 * The narrower list the editor accepts is enforced client-side.
 *
 * Note this admits `image/svg+xml`, which can carry script. That is only safe
 * because every consumer renders the logo through `<img src>`, where SVG script
 * does not execute. Inlining it instead — `dangerouslySetInnerHTML`, `<object>`,
 * a CSS `mask` — would reintroduce the injection this pattern exists to prevent.
 */
const LOGO_DATA_URI_PATTERN = /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/;
const HTTP_URL_SCHEME_PATTERN = /^https?:\/\//;

/** A single resource link displayed in the branding panel. */
const $ResourceLink = z.object({
  href: z.string().max(2000).regex(RESOURCE_LINK_URL_PATTERN, 'Must be an http(s) URL'),
  label: $BrandingText
});

/** Allowed login-panel font sizes, in pixels. Used by the per-section size pickers. */
const FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72] as const;

const $FontSize = z
  .number()
  .int()
  .refine(
    (n): n is (typeof FONT_SIZES)[number] => (FONT_SIZES as readonly number[]).includes(n),
    'Must be a supported font size'
  );

const $BrandingConfig = z.object({
  /** Whether the details section text is rendered bold */
  boldDetails: z.boolean().nullish(),
  /** Whether the instance name is rendered bold (defaults to bold) */
  boldName: z.boolean().nullish(),
  /** Whether the resource links text is rendered bold */
  boldResourceLinks: z.boolean().nullish(),
  /** Whether the tagline (main description) text is rendered bold */
  boldTagline: z.boolean().nullish(),
  /** Custom logo height in pixels, used when logoSize is 'custom' */
  customLogoHeight: z.number().int().positive().max(5000).nullish(),
  /**
   * The uploaded logo image as a data URI (SVG, PNG, JPEG, WebP); used when logoSource is 'upload'.
   * The limit accommodates a 2 MB source image, which is ~2.74M characters once base64-encoded.
   */
  customLogoSrc: z
    .string()
    .max(3_000_000)
    .refine(
      (value) => LOGO_DATA_URI_PATTERN.test(value) || HTTP_URL_SCHEME_PATTERN.test(value),
      'Must be a base64 image data URI, or an http(s) URL'
    )
    .nullish(),
  /** An external logo image URL; used when logoSource is 'url' */
  customLogoUrl: z.string().url().max(2000).regex(HTTP_URL_SCHEME_PATTERN, 'Must be an http(s) URL').nullish(),
  /** Custom logo width in pixels, used when logoSize is 'custom' */
  customLogoWidth: z.number().int().positive().max(5000).nullish(),
  /** The starting gradient color, used when loginTheme is 'custom' */
  customPrimaryColor: $HexColor.nullish(),
  /** The ending gradient color, used when loginTheme is 'custom' */
  customSecondaryColor: $HexColor.nullish(),
  /** Font size (px) for the details section; null/undefined uses the default size */
  detailsFontSize: $FontSize.nullish(),
  /** Whether the custom branded login page is enabled (defaults to false) */
  enableBranding: z.boolean().nullish(),
  /** Extended description / notes shown below the tagline */
  instanceDetails: $BrandingText.nullish(),
  /** The display name of the instance, shown on the login branding panel */
  instanceName: $BrandingText.nullish(),
  /** Short tagline shown on the login branding panel */
  instanceTagline: $BrandingText.nullish(),
  /** The selected background gradient theme for the login page */
  loginTheme: z.enum(LOGIN_THEMES).nullish(),
  /** Horizontal alignment of the logo within the branding panel */
  logoAlignment: z.enum(LOGO_ALIGNMENTS).nullish(),
  /** The preset (or 'custom') logo size shown on the login branding panel */
  logoSize: z.enum(LOGO_SIZES).nullish(),
  /** Selects which logo slot is shown; defaults to 'upload' (or legacy `customLogoSrc`) when unset */
  logoSource: z.enum(LOGO_SOURCES).nullish(),
  /** Horizontal alignment of the instance name within the branding panel */
  nameAlignment: z.enum(LOGO_ALIGNMENTS).nullish(),
  /** Font size (px) for the instance name; null/undefined uses the default size */
  nameFontSize: $FontSize.nullish(),
  /** Overrides the color of all text on the branding panel; null/undefined uses the default */
  panelTextColor: $HexColor.nullish(),
  /** Vertical alignment of the content stack within the branding panel (defaults to the top) */
  panelVerticalAlignment: z.enum(PANEL_VERTICAL_ALIGNMENTS).nullish(),
  /** Optional user-provided links rendered in the branding panel */
  resourceLinks: z.array($ResourceLink).max(50).optional(),
  /** Font size (px) for the resource links; null/undefined uses the default size */
  resourceLinksFontSize: $FontSize.nullish(),
  /** Gradient start color for the right panel when rightPanelTheme is 'custom' */
  rightPanelPrimaryColor: $HexColor.nullish(),
  /** Gradient end color for the right panel when rightPanelTheme is 'custom' */
  rightPanelSecondaryColor: $HexColor.nullish(),
  /** Selected gradient theme for the right-hand login form panel (null = use default background) */
  rightPanelTheme: z.enum(LOGIN_THEMES).nullish(),
  /** Order of the five panel sections */
  sectionsOrder: z
    .array(z.enum(PANEL_SECTIONS))
    .max(5)
    .refine((arr) => new Set(arr).size === arr.length, 'sectionsOrder must not contain duplicates')
    .optional(),
  /** Whether the details section is visible in the branding panel */
  showDetails: z.boolean().nullish(),
  /** Whether to show GitHub and documentation links in the login page footer */
  showFooterLinks: z.boolean().nullish(),
  /** Whether the logo section is visible in the branding panel */
  showLogo: z.boolean().nullish(),
  /** Whether the user-provided resource links section is shown */
  showResourceLinks: z.boolean().nullish(),
  /** Whether the main description (tagline) section is visible */
  showTagline: z.boolean().nullish(),
  /** Font size (px) for the tagline (main description); null/undefined uses the default size */
  taglineFontSize: $FontSize.nullish()
});

/** Upper bound (in days) for a configured assignment validity period; roughly ten years. */
const MAX_ASSIGNMENT_DURATION_DAYS = 3650;

/** The instance-wide default validity period (in days) applied to new remote assignments. */
const $DefaultAssignmentDurationDays = z.number().int().positive().max(MAX_ASSIGNMENT_DURATION_DAYS);

const $DisplayTimeZone = z.enum(['UTC', 'local']);
const DEFAULT_DISPLAY_TIME_ZONE = 'UTC' satisfies z.infer<typeof $DisplayTimeZone>;

/** How a table draws a coloured value: a dot beside the label, the label tinted, or no colour at all. */
const $TableColorMode = z.enum(['tags', 'text', 'none']);

const DEFAULT_TABLE_COLOR_MODE = 'tags' satisfies z.infer<typeof $TableColorMode>;

const $SetupState = z.object({
  activeLanguages: $ActiveLanguages,
  branding: $BrandingConfig.nullish(),
  defaultAssignmentDurationDays: $DefaultAssignmentDurationDays.nullish(),
  displayTimeZone: $DisplayTimeZone.default(DEFAULT_DISPLAY_TIME_ZONE),
  /** Whether the group-scoped bulk remote assignment page is offered. */
  isBulkRemoteAssignmentsEnabled: z.boolean().nullish(),
  isDemo: z.boolean(),
  isExperimentalFeaturesEnabled: z.boolean().nullish(),
  isGatewayEnabled: z.boolean(),
  /**
   * Whether outgoing email is globally enabled and configured. A derived, non-secret
   * flag (the SMTP configuration itself is admin-only, via the dedicated mail
   * endpoints) that lets the client hide all email-related UI when mail is off.
   *
   * Derived on every request rather than stored, so unlike the flags around it this one is never
   * absent and defaults rather than reading as nullable: a client then decides whether to offer
   * email on a boolean, with no `?? false` at each of its call sites.
   */
  isMailEnabled: z.boolean().default(false),
  isSetup: z.boolean().nullable(),
  release: $ReleaseInfo,
  /** The celebration an instance draws when a series instrument is completed; a group may override it. */
  seriesCompletionAnimation: $SeriesCompletionAnimation.default(DEFAULT_SERIES_COMPLETION_ANIMATION),
  tableColorMode: $TableColorMode.default(DEFAULT_TABLE_COLOR_MODE),
  uptime: z.number()
});

const $UpdateSetupStateData = z.object({
  activeLanguages: $ActiveLanguages.optional(),
  branding: $BrandingConfig.nullish(),
  defaultAssignmentDurationDays: $DefaultAssignmentDurationDays.nullish(),
  displayTimeZone: $DisplayTimeZone.optional(),
  isBulkRemoteAssignmentsEnabled: z.boolean().nullish(),
  isExperimentalFeaturesEnabled: z.boolean().nullish(),
  seriesCompletionAnimation: $SeriesCompletionAnimation.optional(),
  tableColorMode: $TableColorMode.optional()
});

const $CreateAdminData = $BaseUserData.omit({
  basePermissionLevel: true,
  groupIds: true
});

const $InitAppOptions = z.object({
  admin: $CreateAdminData,
  dummySubjectCount: z.number().int().nonnegative().optional(),
  enableExperimentalFeatures: z.boolean(),
  initDemo: z.boolean(),
  recordsPerSubject: z.number().int().nonnegative().optional(),
  setupToken: z.string()
});

/**
 * Why the setup token was refused, for the refusal that the setup page explains. Sent in the response
 * body, beside `message` and `statusCode`.
 */
const $SetupTokenRefusal = z.object({ code: z.enum(['SETUP_TOKEN_INCORRECT', 'SETUP_TOKEN_NOT_DEFINED']) });

// ── Exports ──────────────────────────────────────────────────────────────────

export type BrandingConfig = z.infer<typeof $BrandingConfig>;
export type BrandingText = z.infer<typeof $BrandingText>;
export type CreateAdminData = z.infer<typeof $CreateAdminData>;
export type DevelopmentReleaseInfo = z.infer<typeof $DevelopmentReleaseInfo>;
export type DisplayTimeZone = z.infer<typeof $DisplayTimeZone>;
export type $InitAppOptions = z.infer<typeof $InitAppOptions>;
export type LoginTheme = (typeof LOGIN_THEMES)[number];
export type LogoAlignment = (typeof LOGO_ALIGNMENTS)[number];
export type LogoSize = (typeof LOGO_SIZES)[number];
export type LogoSource = (typeof LOGO_SOURCES)[number];
export type PanelSection = (typeof PANEL_SECTIONS)[number];
export type PanelVerticalAlignment = (typeof PANEL_VERTICAL_ALIGNMENTS)[number];
export type ProductionReleaseInfo = z.infer<typeof $ProductionReleaseInfo>;
export type ReleaseInfo = z.infer<typeof $ReleaseInfo>;
export type ResourceLink = z.infer<typeof $ResourceLink>;
export type SetupState = z.infer<typeof $SetupState>;
export type SetupTokenRefusal = z.infer<typeof $SetupTokenRefusal>;
export type TableColorMode = z.infer<typeof $TableColorMode>;
export type $UpdateSetupStateData = z.infer<typeof $UpdateSetupStateData>;

export {
  $BrandingConfig,
  $DevelopmentReleaseInfo,
  $DisplayTimeZone,
  $InitAppOptions,
  $ProductionReleaseInfo,
  $ReleaseInfo,
  $SetupState,
  $SetupTokenRefusal,
  $TableColorMode,
  $UpdateSetupStateData,
  DEFAULT_DISPLAY_TIME_ZONE,
  DEFAULT_TABLE_COLOR_MODE,
  FONT_SIZES,
  LOGIN_THEMES,
  LOGO_ALIGNMENTS,
  LOGO_SIZES,
  MAX_ASSIGNMENT_DURATION_DAYS,
  PANEL_SECTIONS,
  PANEL_VERTICAL_ALIGNMENTS
};
