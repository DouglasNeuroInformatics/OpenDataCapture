import type { InstrumentKind, Json } from '@opendatacapture/runtime-core';
import type { Promisable, Simplify } from 'type-fest';

import type { FileInstrumentContentSubmitResult } from '../FileInstrumentContent';
import type { FormContentSubmitResult } from '../FormContent';
import type { InteractiveContentSubmitResult } from '../InteractiveContent';

export type AnyContentResult =
  | FileInstrumentContentSubmitResult
  | FormContentSubmitResult
  | InteractiveContentSubmitResult;

// eslint-disable-next-line @typescript-eslint/no-namespace -- the namespace shares the type's name, so consumers write `InstrumentSubmitHandler.AnyContext`, which a type alias cannot offer
export namespace InstrumentSubmitHandler {
  type ContextMixin<TResult extends { [key: string]: any }> = Simplify<
    TResult & {
      data: Json;
      instrumentId: string;
    }
  >;

  type FileContext = ContextMixin<FileInstrumentContentSubmitResult>;

  type FormContext = ContextMixin<FormContentSubmitResult>;

  type InteractiveContext = ContextMixin<InteractiveContentSubmitResult>;

  type SeriesContext = ContextMixin<{
    complete: boolean;
    itemIndex: number;
    kind: Extract<InstrumentKind, 'SERIES'>;
    /** The id of the series instrument orchestrating this submission (instrumentId is the scalar item). */
    seriesInstrumentId: string;
    /** Whether the series moves from one item to the next with no screen in between, so none confirms the save. */
    skipProgress: boolean;
  }>;

  export type ScalarContext = FileContext | FormContext | InteractiveContext;

  export type AnyContext = ScalarContext | SeriesContext;
}

export type InstrumentSubmitHandler<TKind extends InstrumentKind = any> = (
  context: Extract<InstrumentSubmitHandler.AnyContext, { kind: TKind }>
) => Promisable<void>;
