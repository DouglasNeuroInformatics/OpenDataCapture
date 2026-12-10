import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SeriesCompletionAnimationPreview } from '../SeriesCompletionAnimationPreview';

import '@/services/i18n';

const mocks = vi.hoisted(() => ({ prefersReducedMotion: false }));

vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => mocks.prefersReducedMotion
}));

const previewButton = () => screen.getByTestId('series-completion-animation-preview-button');

const overlay = () => screen.queryByTestId('series-completion-animation-preview');

describe('SeriesCompletionAnimationPreview', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    mocks.prefersReducedMotion = false;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('should draw nothing until the reader asks to see it', () => {
    render(<SeriesCompletionAnimationPreview animation="confetti" />);
    expect(overlay()).toBeNull();
  });

  it('should play the chosen animation over the page when pressed', () => {
    render(<SeriesCompletionAnimationPreview animation="stars" />);
    fireEvent.click(previewButton());
    expect(screen.getByTestId('completion-stars')).toBeTruthy();
  });

  it('should take the animation off the page once it has run its course', () => {
    vi.useFakeTimers();
    render(<SeriesCompletionAnimationPreview animation="confetti" />);
    fireEvent.click(previewButton());
    act(() => {
      vi.advanceTimersByTime(5500);
    });
    expect(overlay()).toBeNull();
  });

  it('should restart the animation rather than leave the finished one mounted', () => {
    vi.useFakeTimers();
    render(<SeriesCompletionAnimationPreview animation="confetti" />);
    fireEvent.click(previewButton());
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    fireEvent.click(previewButton());
    // The first press would have ended by now; the second one is still running its full course.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(overlay()).toBeTruthy();
  });

  it('should play out the animation it was started with, so changing the selection mid-preview does not swap it', () => {
    const { rerender } = render(<SeriesCompletionAnimationPreview animation="stars" />);
    fireEvent.click(previewButton());
    rerender(<SeriesCompletionAnimationPreview animation="balloons" />);
    expect(screen.getByTestId('completion-stars')).toBeTruthy();
  });

  it('should play the new selection once the reader asks for it again', () => {
    const { rerender } = render(<SeriesCompletionAnimationPreview animation="stars" />);
    fireEvent.click(previewButton());
    rerender(<SeriesCompletionAnimationPreview animation="balloons" />);
    fireEvent.click(previewButton());
    expect(screen.getByTestId('completion-balloons')).toBeTruthy();
  });

  it('should offer no preview where nothing would be drawn', () => {
    render(<SeriesCompletionAnimationPreview animation="none" />);
    expect(previewButton().hasAttribute('disabled')).toBe(true);
  });

  it('should say why it offers no preview to a reader whose system asks for reduced motion, rather than draw an empty overlay', () => {
    mocks.prefersReducedMotion = true;
    render(<SeriesCompletionAnimationPreview animation="confetti" />);
    expect(previewButton().hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('series-completion-animation-reduced-motion')).toBeTruthy();
  });

  it('should not explain the reduced-motion override where nothing was chosen to be drawn anyway', () => {
    mocks.prefersReducedMotion = true;
    render(<SeriesCompletionAnimationPreview animation="none" />);
    expect(screen.queryByTestId('series-completion-animation-reduced-motion')).toBeNull();
  });
});
