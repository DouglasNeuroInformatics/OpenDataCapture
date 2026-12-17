import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WalkthroughPicker } from '../WalkthroughPicker';

import '@/services/i18n';

const renderPicker = ({
  isOpen = true,
  onDismiss = vi.fn(),
  onSelect = vi.fn(),
  walkthroughs = ['WELCOME', 'REMOTE_ASSIGNMENT', 'BULK_REMOTE_ASSIGNMENTS']
}: Partial<Parameters<typeof WalkthroughPicker>[0]> = {}) => {
  render(<WalkthroughPicker isOpen={isOpen} walkthroughs={walkthroughs} onDismiss={onDismiss} onSelect={onSelect} />);
  return { onDismiss, onSelect };
};

/** The option buttons, told apart from the dialog's own close button by their test id. */
const optionTestIds = () => {
  return screen
    .getAllByRole('button')
    .map((button) => button.getAttribute('data-testid'))
    .filter((testId) => testId?.startsWith('walkthrough-option-'));
};

describe('WalkthroughPicker', () => {
  afterEach(cleanup);

  it('should offer one button per tutorial, in the order they were given', () => {
    renderPicker();
    expect(optionTestIds()).toEqual([
      'walkthrough-option-WELCOME',
      'walkthrough-option-REMOTE_ASSIGNMENT',
      'walkthrough-option-BULK_REMOTE_ASSIGNMENTS'
    ]);
  });

  it('should describe each tutorial, so the user can tell which one answers their question', () => {
    renderPicker({ walkthroughs: ['REMOTE_ASSIGNMENT'] });
    expect(screen.getByTestId('walkthrough-option-REMOTE_ASSIGNMENT').textContent).toBe(
      'Remote Assignment for One SubjectHow to create a link for one subject to complete an instrument at home.'
    );
  });

  it('should offer only the tutorials it was given', () => {
    renderPicker({ walkthroughs: ['WELCOME'] });
    expect(screen.queryByTestId('walkthrough-option-REMOTE_ASSIGNMENT')).toBeNull();
  });

  it('should report the tutorial the user picked', () => {
    const { onSelect } = renderPicker();
    fireEvent.click(screen.getByTestId('walkthrough-option-BULK_REMOTE_ASSIGNMENTS'));
    expect(onSelect).toHaveBeenCalledWith('BULK_REMOTE_ASSIGNMENTS');
  });

  it('should report being dismissed, so no tutorial is left waiting to be chosen', () => {
    const { onDismiss } = renderPicker();
    fireEvent.keyDown(screen.getByTestId('walkthrough-picker'), { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalled();
  });

  it('should show nothing while it is closed', () => {
    renderPicker({ isOpen: false });
    expect(screen.queryByTestId('walkthrough-picker')).toBeNull();
  });
});
