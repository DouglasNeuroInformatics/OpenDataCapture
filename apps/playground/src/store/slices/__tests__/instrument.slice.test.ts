import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstrumentRepository } from '@/models/instrument-repository.model';
import { useAppStore } from '@/store';

import { createInstrumentSlice, loadDefaultInstruments } from '../instrument.slice';

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument = {
    category: 'Templates',
    files: [{ content: 'export default "template";', name: 'index.ts' }],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument], defaultSelectedInstrument };
});

const mine: InstrumentRepository = {
  category: 'Saved',
  files: [{ content: 'export default "mine";', name: 'index.ts' }],
  id: 'mine',
  kind: null,
  label: 'Mine'
};

const other: InstrumentRepository = {
  category: 'Saved',
  files: [{ content: 'export default "other";', name: 'index.ts' }],
  id: 'other',
  kind: null,
  label: 'Other'
};

const { addInstrument, importSharedInstrument, removeInstrument, setSelectedInstrument, updateSelectedInstrument } =
  createInstrumentSlice(useAppStore.setState.bind(useAppStore), useAppStore.getState, useAppStore);

describe('createInstrumentSlice', () => {
  beforeEach(() => {
    useAppStore.setState(loadDefaultInstruments);
    addInstrument(structuredClone(mine));
    addInstrument(structuredClone(other));
    setSelectedInstrument(mine.id);
  });

  it("should load the default instrument's files when the selected instrument is removed, so the editor never shows a deleted instrument", () => {
    removeInstrument(mine.id);
    const state = useAppStore.getState();
    expect(state.selectedInstrument.id).toBe('default');
    expect(state.files).toEqual([{ content: 'export default "template";', name: 'index.ts' }]);
    expect(state.indexFilename).toBe('index.ts');
    expect(state.openFilenames).toEqual(['index.ts']);
    expect(state.selectedFilename).toBe('index.ts');
  });

  it('should leave the selection and editor unchanged when a different instrument is removed', () => {
    removeInstrument(other.id);
    const state = useAppStore.getState();
    expect(state.instruments.map(({ id }) => id)).toEqual(['default', 'mine']);
    expect(state.selectedInstrument.id).toBe(mine.id);
    expect(state.files).toEqual(mine.files);
  });

  describe('importSharedInstrument', () => {
    const link = {
      files: [{ content: 'export default "shared";', name: 'index.ts' }],
      isFullscreen: false,
      label: 'Shared',
      shareKey: 'link'
    };
    const editedFiles = [{ content: 'export default "edited";', name: 'index.ts' }];

    const getLabels = () => useAppStore.getState().instruments.map(({ label }) => label);

    it('should add the instrument of a link that has not been opened before, and select it', () => {
      importSharedInstrument(link);
      const state = useAppStore.getState();
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other', 'Shared']);
      expect(state.selectedInstrument).toMatchObject({ category: 'Saved', files: link.files, label: 'Shared' });
      expect(state.files).toEqual(link.files);
    });

    it("should select the instrument a link already created instead of adding a copy, so opening the link again keeps the user's edits", () => {
      importSharedInstrument(link);
      updateSelectedInstrument({ files: editedFiles });
      setSelectedInstrument(mine.id);
      importSharedInstrument(link);
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other', 'Shared']);
      expect(useAppStore.getState()).toMatchObject({ files: editedFiles, selectedInstrument: { label: 'Shared' } });
    });

    it('should import a link whose label a template uses under a suffixed label, and select that copy the next time', () => {
      const templateLink = { ...link, label: 'Unilingual Form' };
      importSharedInstrument(templateLink);
      importSharedInstrument(templateLink);
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other', 'Unilingual Form (1)']);
      expect(useAppStore.getState().selectedInstrument.label).toBe('Unilingual Form (1)');
    });

    it('should select an instrument with the label and files of the link, so an unedited template or an import from an earlier version is not copied', () => {
      importSharedInstrument({ ...link, files: other.files, label: other.label });
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other']);
      expect(useAppStore.getState().selectedInstrument.id).toBe(other.id);
    });

    it('should save the instrument of a preview link without opening it, so the draft in the editor is still there afterwards', () => {
      useAppStore.getState().updateFile('index.ts', { content: 'unsaved' });
      importSharedInstrument({ ...link, isFullscreen: true });
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other', 'Shared']);
      expect(useAppStore.getState()).toMatchObject({
        files: [{ content: 'unsaved', name: 'index.ts' }],
        selectedInstrument: { id: mine.id }
      });
    });

    it('should keep unsaved edits when the link opens the instrument already in the editor', () => {
      importSharedInstrument(link);
      useAppStore.getState().updateFile('index.ts', { content: 'unsaved' });
      importSharedInstrument(link);
      expect(useAppStore.getState().files).toEqual([{ content: 'unsaved', name: 'index.ts' }]);
    });

    it('should recognize every link that opened an instrument, so sharing an edited import does not detach it from its first link', () => {
      importSharedInstrument(link);
      updateSelectedInstrument({ files: editedFiles });
      const linkToEdits = { ...link, files: editedFiles, shareKey: 'link to edits' };
      importSharedInstrument(linkToEdits);
      updateSelectedInstrument({ files: [] });
      importSharedInstrument(link);
      importSharedInstrument(linkToEdits);
      expect(getLabels()).toEqual(['Unilingual Form', 'Mine', 'Other', 'Shared']);
    });
  });

  it('should save exactly the files it is given, so a file deleted in the editor neither returns nor leaves a duplicate', () => {
    const index = { content: '', name: 'index.ts' };
    const a = { content: '', name: 'a.ts' };
    const b = { content: '', name: 'b.ts' };
    updateSelectedInstrument({ files: [index, a, b] });
    updateSelectedInstrument({ files: [index, b] });
    const state = useAppStore.getState();
    expect(state.selectedInstrument.files).toEqual([index, b]);
    expect(state.instruments.find(({ id }) => id === mine.id)).toEqual({ ...mine, files: [index, b] });
  });
});
