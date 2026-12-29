// @vitest-environment happy-dom

import { useState } from 'react';

import { Dialog } from '@douglasneuroinformatics/libui/components';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ContextMenu } from '../ContextMenu';

// Test scaffolding rather than copy, so it is not translated -- `jsx-no-literals` still applies here.
const LABELS = { cancel: 'Cancel', confirm: 'Confirm', delete: 'Delete', file: 'File' };

const MenuWithDialog = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <ContextMenu>
        <ContextMenu.Trigger>{LABELS.file}</ContextMenu.Trigger>
        <ContextMenu.Content>
          <ContextMenu.Item onSelect={() => setIsOpen(true)}>{LABELS.delete}</ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <Dialog.Content>
          <Dialog.Title>{LABELS.confirm}</Dialog.Title>
          <button type="button" onClick={() => setIsOpen(false)}>
            {LABELS.cancel}
          </button>
        </Dialog.Content>
      </Dialog>
    </>
  );
};

describe('ContextMenu', () => {
  afterEach(() => {
    cleanup();
  });

  it('should leave the page clickable after a dialog opened from it closes', async () => {
    render(<MenuWithDialog />);
    fireEvent.contextMenu(screen.getByText(LABELS.file));
    fireEvent.click(screen.getByRole('menuitem', { name: LABELS.delete }));
    fireEvent.click(await screen.findByRole('button', { name: LABELS.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.pointerEvents).toBe('');
  });
});
