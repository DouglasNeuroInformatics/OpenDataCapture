import type { RefObject } from 'react';

import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import { useReducedMotion } from 'motion/react';
import { match } from 'ts-pattern';

import { CompletionBalloons } from './CompletionBalloons';
import { CompletionConfetti } from './CompletionConfetti';
import { CompletionFireworks } from './CompletionFireworks';
import { CompletionRipple } from './CompletionRipple';
import { CompletionStars } from './CompletionStars';

export type CompletionCelebrationProps = {
  /** Which celebration to draw; `none` draws nothing, for subjects a celebration would not suit. */
  animation: SeriesCompletionAnimation;
  /** The completion check mark, which the ripple spreads from; the others ignore it. */
  checkMark?: RefObject<Element | null>;
};

/** The celebration laid over the completion message of a series instrument. */
export const CompletionCelebration = ({ animation, checkMark }: CompletionCelebrationProps) => {
  // Every celebration is decoration that moves across the whole panel, so a reader who has asked
  // their system for reduced motion is shown none of them, whatever an administrator chose.
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return null;
  }
  return match(animation)
    .with('balloons', () => <CompletionBalloons />)
    .with('confetti', () => <CompletionConfetti />)
    .with('fireworks', () => <CompletionFireworks />)
    .with('ripple', () => <CompletionRipple anchor={checkMark} />)
    .with('stars', () => <CompletionStars />)
    .with('none', () => null)
    .exhaustive();
};
