// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { EditorTab } from '../EditorTab';

const store = vi.hoisted(() => ({
  state: {
    selectedFilename: 'b.ts',
    selectFile: (_filename: string) => undefined
  }
}));

vi.mock('@/store', () => ({
  useAppStore: <TSelected,>(selector: (state: typeof store.state) => TSelected) => selector(store.state)
}));

describe('EditorTab', () => {
  const onClose = vi.fn();

  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    store.state.selectFile = vi.fn();
    render(
      <>
        <EditorTab filename="a.ts" onClose={onClose} />
        <EditorTab filename="b.ts" onClose={() => undefined} />
      </>
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('should close its file without selecting it from a button of its own, so closing a background tab keeps the active one', () => {
    fireEvent.click(screen.getByRole('button', { name: 'Close a.ts' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(store.state.selectFile).not.toHaveBeenCalled();
  });

  it('should select its file, not close it, when its name is clicked', () => {
    fireEvent.click(screen.getByRole('button', { name: 'a.ts' }));
    expect(store.state.selectFile).toHaveBeenCalledExactlyOnceWith('a.ts');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should mark only the tab of the selected file as current', () => {
    expect(screen.getByRole('button', { name: 'a.ts' }).getAttribute('aria-current')).toBe('false');
    expect(screen.getByRole('button', { name: 'b.ts' }).getAttribute('aria-current')).toBe('true');
  });
});
