import type { ReactNode } from 'react';

import type { Language, SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import type { InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';

import { ScalarInstrumentRenderer } from './ScalarInstrumentRenderer';
import { SeriesInstrumentRenderer } from './SeriesInstrumentRenderer';

import type { LocalizedText, SubjectDisplayInfo } from '../../types';
import type { NavigationBlockerComponent } from '../NavigationBlockerDialog';
import type { InstrumentSubmitHandler } from './types';

export type InstrumentRendererProps = {
  /** Content rendered directly above the "Begin" button on the overview screen. */
  beforeBegin?: ReactNode;
  className?: string;
  /**
   * The celebration drawn over a series instrument's completion message. Defaults to
   * `DEFAULT_SERIES_COMPLETION_ANIMATION`, which is new behaviour: before it the completion screen
   * drew no celebration at all, so a host that passes nothing now celebrates. `none` draws nothing.
   * Ignored by a scalar instrument, which has no completion screen of its own.
   */
  completionAnimation?: SeriesCompletionAnimation;
  /** When true, the "Begin" button on the overview screen is disabled. */
  disableBegin?: boolean;
  /** Whether to disable copy, download, print in the final summary */
  disableSummaryActions?: boolean;
  initialSeriesIndex?: number;
  /**
   * The language to run the instrument in, leaving the interface language alone. Defaults to the interface language.
   * Naming one also skips an interactive instrument's own language selection screen, since the choice is made.
   */
  language?: Language;
  NavigationBlocker?: NavigationBlockerComponent;
  onSubmit: InstrumentSubmitHandler;
  /**
   * Whether the host's `onSubmit` persists each submission, and so whether the subject may be told
   * their results were saved. A preview leaves it off, since nothing it submits is kept.
   */
  savesSubmissions?: boolean;
  subject?: SubjectDisplayInfo;
  /** A localizable label for the submit button shown on the instrument's form(s). */
  submitButtonLabel?: LocalizedText;
  target: InstrumentBundleContainer;
  /** The collection timestamp saved with the record, including for retrospective sessions. */
  timeCollected?: number;
  /** Time zone for the completion summary, using the host browser by default. */
  timeZone?: string;
};

export const InstrumentRenderer = ({ target, ...props }: InstrumentRendererProps) => {
  if (target.kind === 'SERIES') {
    return <SeriesInstrumentRenderer target={target} {...props} />;
  }
  return <ScalarInstrumentRenderer target={target} {...props} />;
};
