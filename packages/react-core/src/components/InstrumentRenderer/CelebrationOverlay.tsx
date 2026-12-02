import type { ReactNode, Ref } from 'react';

import { cn } from '@douglasneuroinformatics/libui/utils';
import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';

export type CelebrationOverlayProps = {
  /** Draws the marks from the middle of the overlay, for a celebration that has no edge to start from. */
  centered?: boolean;
  children: ReactNode;
  /** Names the overlay `completion-<name>`, which is the contract the test suites select on. */
  name: Exclude<SeriesCompletionAnimation, 'none'>;
  /** The overlay's own element, for a celebration that places its marks against this box. */
  ref?: Ref<HTMLDivElement>;
};

/**
 * The box every celebration is drawn in: laid over the completion message, clipping its marks at
 * its own edges, taking no clicks, and hidden from assistive technology since it carries no meaning.
 */
export const CelebrationOverlay = ({ centered, children, name, ref }: CelebrationOverlayProps) => (
  <div
    aria-hidden
    className={cn(
      'pointer-events-none absolute inset-0 overflow-hidden',
      centered && 'flex items-center justify-center'
    )}
    data-testid={`completion-${name}`}
    ref={ref}
  >
    {children}
  </div>
);
