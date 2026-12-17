/* eslint-disable @typescript-eslint/no-namespace -- InteractiveInstrument is one published name for the instrument type and its member types, which only a namespace merges */

import type { Merge, Promisable } from 'type-fest';

import type { Json, Language } from './core.js';
import type {
  InstrumentLanguage,
  InstrumentMeasures,
  InstrumentMeasuresData,
  ScalarInstrument
} from './instrument.base.js';

/** @public */
declare namespace InteractiveInstrument {
  export type Data = Json;
}

/** @public */
declare type InteractiveInstrument<
  TData extends InteractiveInstrument.Data = InteractiveInstrument.Data,
  TLanguage extends InstrumentLanguage = InstrumentLanguage
> = Merge<
  ScalarInstrument<TData, TLanguage>,
  {
    content: {
      /** attributes to inject in the iframe head */
      readonly __injectHead?: {
        /** an array of base64 encoded legacy scripts */
        readonly scripts?: readonly string[];
        /** base64 encoded css */
        readonly style?: string;
      };
      /** whether to enter fullscreen mode automatically when the instrument content is shown */
      defaultFullscreen?: boolean;
      /** whether to block users from changing languages during an instrument */
      enableLanguageLock?: boolean;
      /** whether to provide an initial screen to select language before the instrument, unless the host has already chosen one */
      enableLanguageSelect?: boolean;
      /** whether to enable a button above the instrument to change languages */
      enableLanguageToggle?: boolean;
      html?: string;
      meta?: {
        [name: string]: string;
      };
      render: (done: (data: TData) => void) => Promisable<void>;
      staticAssets?: {
        [key: string]: string;
      };
    };
    kind: 'INTERACTIVE';
    measures: InstrumentMeasures<InstrumentMeasuresData<TData, InteractiveInstrument.Data>, TLanguage> | null;
  }
>;

/** @internal */
type AnyUnilingualInteractiveInstrument = InteractiveInstrument<InteractiveInstrument.Data, Language>;

/** @internal */
type AnyMultilingualInteractiveInstrument = InteractiveInstrument<InteractiveInstrument.Data, Language[]>;

export type { AnyMultilingualInteractiveInstrument, AnyUnilingualInteractiveInstrument, InteractiveInstrument };
