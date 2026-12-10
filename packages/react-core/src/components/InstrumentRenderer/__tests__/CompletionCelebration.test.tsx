import { useRef } from 'react';

import type { SeriesCompletionAnimation } from '@opendatacapture/schemas/core';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CompletionCelebration } from '../CompletionCelebration';
import { CompletionRipple } from '../CompletionRipple';

// `motion` reads the reduced-motion media query once per module instance and caches the answer, so a
// stubbed `window.matchMedia` arrives too late for any test but the first. Its hook is mocked
// instead, leaving every motion component itself real.
const mocks = vi.hoisted(() => ({ prefersReducedMotion: false }));

vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => mocks.prefersReducedMotion
}));

/** Every celebration that draws something, with the overlay testid it draws it in. */
const CASES: [animation: Exclude<SeriesCompletionAnimation, 'none'>, testId: string][] = [
  ['balloons', 'completion-balloons'],
  ['confetti', 'completion-confetti'],
  ['fireworks', 'completion-fireworks'],
  ['ripple', 'completion-ripple'],
  ['stars', 'completion-stars']
];

describe('CompletionCelebration', () => {
  afterEach(() => {
    cleanup();
    mocks.prefersReducedMotion = false;
  });

  it.each(CASES)('should draw the %s an administrator asked for', (animation, testId) => {
    render(<CompletionCelebration animation={animation} />);
    expect(screen.getByTestId(testId)).toBeTruthy();
  });

  it('should hide every celebration from assistive technology, since none of them carries meaning', () => {
    for (const [animation, testId] of CASES) {
      const { unmount } = render(<CompletionCelebration animation={animation} />);
      expect(screen.getByTestId(testId).getAttribute('aria-hidden')).toBe('true');
      unmount();
    }
  });

  it('should draw nothing at all for none, so a celebration never reaches a subject it would not suit', () => {
    const { container } = render(<CompletionCelebration animation="none" />);
    expect(container.innerHTML).toBe('');
  });

  it('should spread the ripple from the check mark the host points it at', () => {
    // The celebration comes before the check mark, as it does on the completion screen: a ref is
    // attached as the commit walks the tree, so this is the order that finds it last — and finding
    // nothing would centre the rings in the panel, which is right across and wrong down.
    const CheckMarkRipple = () => {
      const checkMark = useRef<HTMLSpanElement>(null);
      return (
        <div>
          <CompletionRipple anchor={checkMark} />
          <span ref={checkMark} />
        </div>
      );
    };
    render(<CheckMarkRipple />);
    // A ring placed against an origin is pulled back onto it by its own translate; a centred one is
    // laid out by the overlay and carries none.
    const ring = screen.getByTestId('completion-ripple').firstElementChild as HTMLElement;
    expect(ring.style.translate).toBe('-50% -50%');
  });

  it('should spread the ripple from the middle where the host points it at nothing, as a preview does', () => {
    render(<CompletionRipple />);
    const ring = screen.getByTestId('completion-ripple').firstElementChild as HTMLElement;
    expect(ring.style.translate).toBeFalsy();
  });

  it('should draw nothing for a reader whose system asks for reduced motion, whatever was chosen', () => {
    mocks.prefersReducedMotion = true;
    const { container } = render(<CompletionCelebration animation="confetti" />);
    expect(container.innerHTML).toBe('');
  });
});
