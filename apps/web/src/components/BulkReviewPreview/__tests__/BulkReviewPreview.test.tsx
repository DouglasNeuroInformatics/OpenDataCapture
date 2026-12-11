import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BulkReviewPreview } from '../BulkReviewPreview';

import '@/services/i18n';

/** Read from the class the component renders, so the ring itself is what the assertions hold. */
const isRinged = (testId: string) => [...screen.getByTestId(testId).classList].includes('ring-2');

describe('BulkReviewPreview', () => {
  afterEach(() => {
    cleanup();
  });

  it('should name the screen it draws, so a reader knows which one the step is about', () => {
    render(<BulkReviewPreview emphasis="checks" />);
    expect(screen.getByText('Review and Create')).toBeTruthy();
  });

  it('should ring what the batch is checked against for the step that describes the checks', () => {
    render(<BulkReviewPreview emphasis="checks" />);
    expect([isRinged('bulk-review-preview-checks'), isRinged('bulk-review-preview-create')]).toEqual([true, false]);
  });

  it('should ring the button instead for the step that describes creating the assignments', () => {
    render(<BulkReviewPreview emphasis="create" />);
    expect([isRinged('bulk-review-preview-checks'), isRinged('bulk-review-preview-create')]).toEqual([false, true]);
  });

  it('should say in its caption that the numbers are examples, which a screen reader reaches', () => {
    render(<BulkReviewPreview emphasis="checks" />);
    expect(screen.getByText('A drawing of the Review screen, with example numbers rather than your own.')).toBeTruthy();
  });
});
