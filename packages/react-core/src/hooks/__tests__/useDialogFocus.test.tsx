import { useRef, useState } from 'react';

import { Dialog } from '@douglasneuroinformatics/libui/components';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useDialogFocus } from '../useDialogFocus';

// Test scaffolding rather than copy, so it is not translated -- `jsx-no-literals` still applies here.
const TITLE = 'Dialog';

type HarnessProps = {
  /** Whether the dialog is open from the start, as one the user did not open is, and has a `Dialog.Trigger`. */
  isInitiallyOpen?: boolean;
  /** Whether the button that opens the dialog is gone once it is open, as the item of a closed menu is. */
  isOpenerTransient?: boolean;
  isSafeButtonFocused?: boolean;
};

const Harness = ({ isInitiallyOpen, isOpenerTransient, isSafeButtonFocused }: HarnessProps) => {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen ?? false);
  const safeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogFocus = useDialogFocus({ initialFocusRef: isSafeButtonFocused ? safeButtonRef : undefined });
  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <button aria-label="Menu" type="button" />
      {!(isOpenerTransient && isOpen) && <button aria-label="Open" type="button" onClick={() => setIsOpen(true)} />}
      {isInitiallyOpen && <Dialog.Trigger aria-label="Reopen" />}
      <Dialog.Content {...dialogFocus}>
        <Dialog.Title>{TITLE}</Dialog.Title>
        <Dialog.Description>{TITLE}</Dialog.Description>
        <button aria-label="Destructive" type="button" />
        <button aria-label="Safe" ref={safeButtonRef} type="button" />
      </Dialog.Content>
    </Dialog>
  );
};

const open = () => {
  const opener = screen.getByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};

const close = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

describe('useDialogFocus', () => {
  afterEach(cleanup);

  it('should focus the dialog itself when it opens, so it is announced and a stray Enter presses none of its buttons', () => {
    render(<Harness />);
    open();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
  });

  it('should focus the element the caller names instead', () => {
    render(<Harness isSafeButtonFocused />);
    open();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Safe' }));
  });

  it('should return focus to the element that opened the dialog when it closes', async () => {
    render(<Harness />);
    const opener = open();
    close();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('should return focus to the button of the menu that opened the dialog, since the menu item is gone', async () => {
    render(<Harness isOpenerTransient />);
    open();
    const menu = screen.getByLabelText('Menu');
    menu.focus();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    close();
    await waitFor(() => expect(document.activeElement).toBe(menu));
  });

  it('should ignore what takes the focus while the dialog is open when the element that opened it is still there', async () => {
    render(<Harness />);
    const opener = open();
    screen.getByLabelText('Menu').focus();
    close();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('should leave the focus to Radix, which moves it to the trigger, when nothing had it before the dialog opened', async () => {
    render(<Harness isInitiallyOpen />);
    close();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reopen' })));
  });
});
