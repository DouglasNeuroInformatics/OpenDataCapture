import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CreateSeriesPreview } from '../CreateSeriesPreview';

import '@/services/i18n';

describe('CreateSeriesPreview', () => {
  afterEach(cleanup);

  it('should draw the pop-up without a control that could create a series', () => {
    render(<CreateSeriesPreview />);
    expect(screen.getByTestId('create-series-preview').hasAttribute('inert')).toBe(true);
    expect(screen.getByLabelText('Name').getAttribute('readonly')).not.toBeNull();
    expect(screen.getByText('Create')).toBeTruthy();
  });

  it('should number the selected instruments, so the card can explain the order they run in', () => {
    render(<CreateSeriesPreview />);
    const rows = screen.getByTestId('create-series-preview').querySelectorAll('[class*="grid-cols"]');
    const checked = [...rows].filter((row) => row.querySelector('[data-state="checked"]'));
    expect(checked.map((row) => row.textContent)).toEqual([
      'Brief Psychiatric Rating Scale1',
      'Happiness Questionnaire2'
    ]);
  });
});
