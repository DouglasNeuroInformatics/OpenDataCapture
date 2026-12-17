import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BulkLinksPreview } from '../BulkLinksPreview';

import '@/services/i18n';

describe('BulkLinksPreview', () => {
  beforeEach(() => {
    render(<BulkLinksPreview />);
  });

  afterEach(() => {
    cleanup();
  });

  it('should hold one link per subject, as the screen it stands for does', () => {
    expect(screen.getAllByText(/^https:\/\/example\.org\/assignments\//)).toHaveLength(2);
  });

  it('should count the batch in its heading, so the drawing reads as a finished run', () => {
    expect(screen.getByText('2 Assignments Created')).toBeTruthy();
  });

  it('should draw every button that hands the links on, which is what the step describes', () => {
    const actions = screen.getByTestId('bulk-links-preview-actions');
    expect(
      ['Create More', 'Email All (2)', 'Copy All Links', 'Download CSV'].every((label) => {
        return actions.textContent?.includes(label);
      })
    ).toBe(true);
  });

  it('should show no breadcrumbs, since the wizard has finished by this screen', () => {
    expect(screen.queryByTestId('bulk-breadcrumbs')).toBeNull();
  });
});
