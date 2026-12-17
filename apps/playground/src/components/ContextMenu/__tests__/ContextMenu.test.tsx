// @vitest-environment happy-dom

import { useState } from 'react';

import { Dialog } from '@douglasneuroinformatics/libui/components';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ContextMenu } from '../ContextMenu';

const MenuWithDialog = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <ContextMenu>
        <ContextMenu.Trigger>File</ContextMenu.Trigger>
        <ContextMenu.Content>
          <ContextMenu.Item onSelect={() => setIsOpen(true)}>Delete</ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <Dialog.Content>
          <Dialog.Title>Confirm</Dialog.Title>
          <button type="button" onClick={() => setIsOpen(false)}>
            Cancel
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
    fireEvent.contextMenu(screen.getByText('File'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.pointerEvents).toBe('');
  });
});
