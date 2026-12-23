import { useState } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { NavigationBlockerDialog } from '../NavigationBlockerDialog';

/** A page whose link is held by the dialog, and which has a field that the page it leads to would focus. */
const Page = () => {
  const [isBlocked, setIsBlocked] = useState(false);
  return (
    <div>
      <button aria-label="Link" type="button" onClick={() => setIsBlocked(true)} />
      <input aria-label="Search" />
      <NavigationBlockerDialog
        message="Are you sure?"
        open={isBlocked}
        onCancel={() => setIsBlocked(false)}
        onConfirm={() => setIsBlocked(false)}
      />
    </div>
  );
};

const followLink = () => {
  render(<Page />);
  const link = screen.getByRole('button', { name: 'Link' });
  link.focus();
  fireEvent.click(link);
  return link;
};

describe('NavigationBlockerDialog', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should render nothing observable when closed', () => {
    render(<NavigationBlockerDialog message="Are you sure?" open={false} />);
    expect(screen.queryByTestId('blocker-dialog')).toBeNull();
  });

  it('should render the message when open', () => {
    render(<NavigationBlockerDialog open message="Are you sure?" />);
    expect(screen.getByTestId('blocker-dialog')).toBeTruthy();
    expect(screen.getByText('Are you sure?')).toBeTruthy();
  });

  it('should call onConfirm when the confirm button is clicked', () => {
    const onConfirm = vi.fn();
    render(<NavigationBlockerDialog open message="Are you sure?" onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText('Yes'));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('should call onCancel when the cancel button is clicked', () => {
    const onCancel = vi.fn();
    render(<NavigationBlockerDialog open message="Are you sure?" onCancel={onCancel} />);
    fireEvent.click(screen.getByText('No'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('should call onCancel when Escape is pressed, so the keyboard dismisses it as it does any other dialog', () => {
    const onCancel = vi.fn();
    render(<NavigationBlockerDialog open message="Are you sure?" onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByTestId('blocker-dialog'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('should stay open on Escape for a caller that handles no cancellation', () => {
    render(<NavigationBlockerDialog open message="Are you sure?" />);
    fireEvent.keyDown(screen.getByTestId('blocker-dialog'), { key: 'Escape' });
    expect(screen.getByTestId('blocker-dialog')).toBeTruthy();
  });

  it('should return focus to the link when the user stays', async () => {
    const link = followLink();
    fireEvent.click(screen.getByText('No'));
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('should return focus to the link when the user dismisses the dialog', async () => {
    const link = followLink();
    fireEvent.keyDown(screen.getByTestId('blocker-dialog'), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('should not take the focus back from the next page when the user leaves', async () => {
    followLink();
    fireEvent.click(screen.getByText('Yes'));
    const search = screen.getByRole('textbox', { name: 'Search' });
    search.focus();
    // Radix hands the focus back in a timer that is already queued, so this one runs after it.
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(document.activeElement).toBe(search);
  });

  it('should move focus to the No button when it opens, so a keyboard user lands on the safe choice', () => {
    render(<NavigationBlockerDialog open message="Are you sure?" />);
    expect(document.activeElement).toBe(screen.getByText('No'));
  });
});
