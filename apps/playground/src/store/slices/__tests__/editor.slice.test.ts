import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { createEditorSlice } from '../editor.slice';

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument = {
    category: 'Templates',
    files: [{ content: 'export default {};', name: 'index.ts' }],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument], defaultSelectedInstrument };
});

const { addFile, closeFile, deleteFile, renameFile, setSelectedFileContent } = createEditorSlice(
  useAppStore.setState.bind(useAppStore),
  useAppStore.getState,
  useAppStore
);

describe('createEditorSlice', () => {
  beforeEach(() => {
    useAppStore.setState({
      files: [
        { content: '', name: 'index.ts' },
        { content: '', name: 'a.ts' },
        { content: '', name: 'b.ts' }
      ],
      indexFilename: 'index.ts',
      openFilenames: ['index.ts', 'a.ts', 'b.ts'],
      selectedFilename: 'b.ts'
    });
  });

  it('should keep the active file selected when a background tab is closed', () => {
    closeFile('a.ts');
    expect(useAppStore.getState().openFilenames).toEqual(['index.ts', 'b.ts']);
    expect(useAppStore.getState().selectedFilename).toBe('b.ts');
  });

  it('should keep the active file selected when a file open in a background tab is deleted', () => {
    deleteFile('a.ts');
    expect(useAppStore.getState().openFilenames).toEqual(['index.ts', 'b.ts']);
    expect(useAppStore.getState().selectedFilename).toBe('b.ts');
  });

  it('should select the tab to the left when the active tab is closed', () => {
    closeFile('b.ts');
    expect(useAppStore.getState().selectedFilename).toBe('a.ts');
  });

  it('should select the tab to the left when the active file is deleted', () => {
    deleteFile('b.ts');
    expect(useAppStore.getState().files.map(({ name }) => name)).toEqual(['index.ts', 'a.ts']);
    expect(useAppStore.getState().selectedFilename).toBe('a.ts');
  });

  it('should add a file when none of the files is an index file', () => {
    useAppStore.setState({ files: [{ content: '', name: 'a.ts' }] });
    addFile({ content: '', name: 'c.ts' });
    expect(useAppStore.getState().files.map(({ name }) => name)).toEqual(['a.ts', 'c.ts']);
    expect(useAppStore.getState().indexFilename).toBeNull();
  });

  it('should leave no index file when it is deleted', () => {
    deleteFile('index.ts');
    expect(useAppStore.getState().indexFilename).toBeNull();
  });

  it('should move the tab and selection of an open file to its new name, so edits after a rename reach it', () => {
    expect(renameFile('b.ts', 'c.ts')).toEqual({ status: 'ok' });
    setSelectedFileContent('export const answer = 42;');
    const state = useAppStore.getState();
    expect(state.openFilenames).toEqual(['index.ts', 'a.ts', 'c.ts']);
    expect(state.selectedFilename).toBe('c.ts');
    expect(state.files.at(-1)).toEqual({ content: 'export const answer = 42;', name: 'c.ts' });
  });

  it('should keep the active file selected when a file open in a background tab is renamed', () => {
    renameFile('a.ts', 'c.ts');
    expect(useAppStore.getState().openFilenames).toEqual(['index.ts', 'c.ts', 'b.ts']);
    expect(useAppStore.getState().selectedFilename).toBe('b.ts');
  });

  it.each([
    ['index.tsx', 'index.tsx'],
    ['main.ts', null]
  ])('should resolve the index file again when it is renamed to %s', (updatedName, indexFilename) => {
    renameFile('index.ts', updatedName);
    expect(useAppStore.getState().indexFilename).toBe(indexFilename);
  });

  it.each([
    ['a.ts', 'already-exists'],
    ['b', 'unsupported-extension'],
    ['', 'unsupported-extension']
  ])("should refuse to rename a file to '%s' and say why", (updatedName, reason) => {
    const before = useAppStore.getState();
    expect(renameFile('b.ts', updatedName)).toEqual({ reason, status: 'error' });
    expect(useAppStore.getState()).toBe(before);
  });

  it('should do nothing when the new name is the current one', () => {
    const before = useAppStore.getState();
    expect(renameFile('b.ts', 'b.ts')).toEqual({ status: 'ok' });
    expect(useAppStore.getState()).toBe(before);
  });

  it('should throw when the file to rename does not exist, rather than report that it was renamed', () => {
    expect(() => renameFile('missing.ts', 'c.ts')).toThrow('file does not exist');
  });
});
