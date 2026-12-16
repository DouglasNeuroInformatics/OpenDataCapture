/// <reference types="../../../runtime/v1/global.d.ts" />

import type { ApprovedLicense } from '@opendatacapture/licenses';

import type {
  InstrumentKind,
  InstrumentLanguage,
  InstrumentValidationSchema,
  ScalarInstrumentInternal
} from './types/instrument.base.js';
import type { FileInstrument } from './types/instrument.file.js';
import type { FormInstrument } from './types/instrument.form.js';
import type { InteractiveInstrument } from './types/instrument.interactive.js';
import type { SeriesInstrument } from './types/instrument.series.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions, @typescript-eslint/no-empty-object-type -- OpenDataCaptureContext is an empty interface so runtime/v1/global.d.ts can merge isRepo into it, which a type alias cannot do
  interface OpenDataCaptureContext {}
}

type InternalLicensingRequirements = OpenDataCaptureContext extends { isRepo: true }
  ? {
      details: {
        license: ApprovedLicense;
      };
    }
  : unknown;

/** @public */
// prettier-ignore
export type DiscriminatedInstrument<
  TKind extends InstrumentKind, 
  TLanguage extends InstrumentLanguage, 
  TData
> = [TKind] extends ['FORM']
  ? TData extends FormInstrument.Data
    ? FormInstrument<TData, TLanguage>
    : never
  : [TKind] extends ['INTERACTIVE']
    ? TData extends InteractiveInstrument.Data
      ? InteractiveInstrument<TData, TLanguage>
      : never
    : [TKind] extends ['FILE']
      ? FileInstrument<TLanguage>
      : never;

/** @public */
export type InstrumentDef<
  TKind extends InstrumentKind,
  TLanguage extends InstrumentLanguage,
  TSchema extends InstrumentValidationSchema<unknown>
> = InternalLicensingRequirements &
  Omit<
    DiscriminatedInstrument<TKind, TLanguage, TSchema['_output']>,
    '__runtimeVersion' | 'kind' | 'language' | 'validationSchema'
  > & {
    kind: TKind;
    language: TLanguage;
    validationSchema: TSchema;
  };

/** @public */
export function defineInstrument<
  TKind extends InstrumentKind,
  TLanguage extends InstrumentLanguage,
  TSchema extends InstrumentValidationSchema<unknown>
>(def: InstrumentDef<TKind, TLanguage, TSchema>) {
  return Object.assign(def, {
    __runtimeVersion: 1
  }) as unknown as DiscriminatedInstrument<TKind, TLanguage, TSchema['_output']>;
}

/** @public */
export function defineSeriesInstrument<
  const TItems extends readonly ScalarInstrumentInternal[],
  TLanguage extends InstrumentLanguage
>(
  def: Omit<SeriesInstrument<TLanguage, TItems[number]['name']>, '__runtimeVersion' | 'content'> & {
    content: TItems | { items: TItems; params?: SeriesInstrument.Params<TItems[number]['name']> };
  }
): SeriesInstrument<TLanguage, TItems[number]['name']> {
  return Object.assign(def, {
    __runtimeVersion: 1 as const
  }) as unknown as SeriesInstrument<TLanguage, TItems[number]['name']>;
}
