// @vitest-environment happy-dom

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RenameFileResult } from '@/store/types';

import { EditorFileButton } from '../EditorFileButton';

const store = vi.hoisted(() => ({
  state: {
    indexFilename: 'index.ts',
    renameFile: vi.fn<(currentName: string, updatedName: string) => RenameFileResult>(),
    selectFile: (_filename: string) => undefined
  }
}));

vi.mock('@/store', () => ({
  useAppStore: <TSelected,>(selector: (state: typeof store.state) => TSelected) => selector(store.state)
}));

describe('EditorFileButton', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(async () => {
    // The menu fades out, so it stays in the document until its animation ends.
    const style = document.createElement('style');
    style.textContent = '[role="menu"][data-state="closed"] { animation-name: exit; }';
    document.head.append(style);
    store.state.renameFile.mockReset();
    useNotificationsStore.setState({ notifications: [] });
    render(<EditorFileButton filename="a.ts" isActive={false} onDelete={() => undefined} />);
    fireEvent.contextMenu(screen.getByRole('button'));
    const renameItem = screen.getByRole('menuitem', { name: 'Rename' });
    fireEvent.click(renameItem);
    fireEvent.pointerMove(renameItem, { pointerType: 'mouse' });
    fireEvent.animationEnd(screen.getByRole('menu'), { animationName: 'exit' });
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>('textbox').readOnly).toBe(false));
  });

  afterEach(() => {
    cleanup();
    document.head.replaceChildren();
  });

  it('should focus the name although the mouse moved over the closing menu, so a new one can be typed', async () => {
    // React may run the effect that focuses the name after the render that makes it editable.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')));
  });

  it.each([
    ['already-exists', 'File already exists: b.ts'],
    ['unsupported-extension', 'Unsupported file extension: b.ts']
  ] as const)('should show the old name again and explain why a rename is refused as %s', (reason, message) => {
    store.state.renameFile.mockReturnValue({ reason, status: 'error' });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'b.ts' } });
    fireEvent.keyUp(screen.getByRole('textbox'), { code: 'Enter' });
    expect(store.state.renameFile).toHaveBeenCalledExactlyOnceWith('a.ts', 'b.ts');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('a.ts');
    expect(useNotificationsStore.getState().notifications).toMatchObject([{ message, type: 'error' }]);
  });

  it('should not submit a refused name again on the next click', () => {
    store.state.renameFile.mockImplementation((currentName, updatedName) => {
      return currentName === updatedName ? { status: 'ok' } : { reason: 'already-exists', status: 'error' };
    });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'b.ts' } });
    fireEvent.mouseDown(document.body);
    fireEvent.mouseDown(document.body);
    expect(useNotificationsStore.getState().notifications).toHaveLength(1);
  });
});
