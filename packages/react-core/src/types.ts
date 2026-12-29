import type { Theme } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@douglasneuroinformatics/libui/i18n';
import type { RuntimeNotification } from '@opendatacapture/runtime-core';
import type { Language as InterfaceLanguage } from '@opendatacapture/schemas/core';
import type { Subject } from '@opendatacapture/schemas/subject';

/**
 * Turns on exactly the languages `@opendatacapture/schemas` declares. Every frontend imports this
 * package, and a module augmentation applies program-wide, so this one declaration is what makes
 * libui's `Language` — and therefore `useTranslation` — agree with the rest of the application.
 * Extending rather than listing the languages is what stops the two sets drifting apart.
 */
declare module '@douglasneuroinformatics/libui/i18n' {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the augmentation reopens libui's own `UserConfig` namespace, which only a namespace declaration merges into
  export namespace UserConfig {
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions, @typescript-eslint/no-empty-object-type -- an interface is the only declaration that merges into libui's `LanguageOptions`, and its members come from the extends clause, which is the point
    export interface LanguageOptions extends Record<InterfaceLanguage, true> {}
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- only an interface declaration merges into the DOM's own `GlobalEventHandlersEventMap`
  interface GlobalEventHandlersEventMap {
    addNotification: CustomEvent<RuntimeNotification>;
    changeLanguage: CustomEvent<Language>;
    changeTheme: CustomEvent<Theme>;
    done: CustomEvent<unknown>;
    staticAssetsError: CustomEvent<StaticAssetsError>;
  }
}

/** A localizable string: per-language text that a component resolves with `t()` to the active language. */
export type LocalizedText = {
  [L in Language]: string;
};

/** Sent by an interactive instrument whose static assets could not be set up. */
export type StaticAssetsError = {
  /** Whether the instrument is already on screen, as it is when a page restored by the browser has lost them. */
  isRendered: boolean;
};

export type SubjectDisplayInfo = Pick<Subject, 'dateOfBirth' | 'firstName' | 'id' | 'lastName' | 'sex'>;
