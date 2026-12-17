import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { BulkEmailPreview } from '../BulkEmailPreview';

import '@/services/i18n';

describe('BulkEmailPreview', () => {
  afterEach(cleanup);

  it('should show the email choices and confirmation without enabling a real send', () => {
    render(<BulkEmailPreview />);
    expect(screen.getByTestId('bulk-email-preview').hasAttribute('inert')).toBe(true);
    expect(screen.getByLabelText('Email Template')).toBeTruthy();
    expect(screen.getByLabelText('Email Language')).toBeTruthy();
    expect(screen.getByText('Email')).toBeTruthy();
  });
});
