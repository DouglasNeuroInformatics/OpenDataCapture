import { cleanup, render, screen } from '@testing-library/react';
import qrcode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssignmentPreview } from '../AssignmentPreview';

import '@/services/i18n';

vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }));

describe('AssignmentPreview', () => {
  afterEach(cleanup);

  it.each(['link', 'manage'] as const)('should show a sample link and QR code in the %s panel', (view) => {
    render(<AssignmentPreview view={view} />);
    expect(screen.getByLabelText('Assignment Link').getAttribute('value')).toContain('https://example.org/');
    const canvas = screen.getByTestId('assignment-preview-qr').querySelector('canvas');
    expect(canvas).toBeTruthy();
    expect(qrcode.toCanvas).toHaveBeenCalledWith(
      canvas,
      screen.getByLabelText('Assignment Link').getAttribute('value'),
      expect.any(Object),
      expect.any(Function)
    );
    expect(screen.getByTestId('assignment-preview').hasAttribute('inert')).toBe(true);
  });

  it('should show the fields of the create form, with an expiry still to come and no redirect', () => {
    render(<AssignmentPreview view="create" />);
    const expiry = screen.getByLabelText('Expires At').getAttribute('value')!;
    expect(new Date(expiry).getTime()).toBeGreaterThan(Date.now());
    expect(screen.getByLabelText('Redirect URL (Optional)').getAttribute('value')).toBe('');
    expect(screen.getByLabelText('Language')).toBeTruthy();
    expect(screen.getByText('Submit')).toBeTruthy();
    expect(screen.getByTestId('assignment-preview').hasAttribute('inert')).toBe(true);
  });

  it('should show recipient and language fields in the email sample', () => {
    render(<AssignmentPreview view="email" />);
    expect(screen.getByLabelText('Email Link to Participant').getAttribute('value')).toBe('participant@example.org');
    expect(screen.getByLabelText('Email Language')).toBeTruthy();
    expect(screen.getByLabelText('Email Template')).toBeTruthy();
  });

  it('should show the decision when email and instrument languages differ', () => {
    render(<AssignmentPreview view="language" />);
    expect(screen.getByText('Send Anyway')).toBeTruthy();
    expect(screen.getByText(/written in French/)).toBeTruthy();
  });

  it('should show cancellation only in the management sample', () => {
    render(<AssignmentPreview view="manage" />);
    expect(screen.getByTestId('assignment-preview-management').textContent).toContain('Cancel');
    expect(screen.getByText('Resend Notification').closest('button')?.disabled).toBe(true);
  });
});
