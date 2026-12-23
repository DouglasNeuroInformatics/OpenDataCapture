import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { EmailTemplatePreview } from '../EmailTemplatePreview';

import '@/services/i18n';

describe('EmailTemplatePreview', () => {
  afterEach(cleanup);

  it('should draw the pencil and trash can a group’s own template carries, with nothing behind them', () => {
    render(<EmailTemplatePreview view="row" />);
    expect(screen.getByTestId('template-preview-row').hasAttribute('inert')).toBe(true);
    expect(screen.getByTestId('template-preview-edit')).toBeTruthy();
    expect(screen.getByTestId('template-preview-delete')).toBeTruthy();
  });

  it('should fill the drawn dialog in, so the card can describe an edit rather than a blank form', () => {
    render(<EmailTemplatePreview view="edit" />);
    expect(screen.getByTestId('template-preview-edit-dialog').hasAttribute('inert')).toBe(true);
    expect(screen.getByLabelText('Name').getAttribute('value')).toBe('Baseline Invitation');
    expect(screen.getByLabelText('Body').textContent).toContain('{{url}}');
    expect(screen.getByLabelText('Body').textContent).toContain('{{expiresAt}}');
  });
});
