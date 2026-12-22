import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditorFile } from '@/models/editor-file.model';

const database = vi.hoisted(() => new Map<string, string>());

const idb = vi.hoisted(() => ({
  del: vi.fn(),
  get: vi.fn(),
  set: vi.fn()
}));

vi.mock('idb-keyval', () => idb);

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

function seedDatabase(files: EditorFile[], { label = 'Mine' }: { label?: null | string } = {}) {
  const mine = { category: 'Saved', files, id: 'mine', kind: null, label };
  const state = { instruments: [mine], selectedInstrument: mine, settings: { refreshInterval: 500 } };
  database.set('app', JSON.stringify({ state, version: 1 }));
}

async function loadStore() {
  const { useAppStore } = await import('@/store');
  return useAppStore;
}

describe('useAppStore', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    database.clear();
    useNotificationsStore.setState({ notifications: [] });
    idb.del.mockImplementation((key: string) => Promise.resolve(void database.delete(key)));
    idb.get.mockImplementation((key: string) => Promise.resolve(database.get(key)));
    idb.set.mockImplementation((key: string, value: string) => Promise.resolve(void database.set(key, value)));
  });

  it("should load the selected instrument's saved files into the editor, so a reload never shows the default template under its name", async () => {
    const files = [
      { content: 'export default "mine";', name: 'index.tsx' },
      { content: '', name: 'a.ts' }
    ];
    seedDatabase(files);
    const useAppStore = await loadStore();
    expect(useAppStore.getState()).toMatchObject({
      files,
      indexFilename: 'index.tsx',
      openFilenames: ['index.tsx'],
      selectedFilename: 'index.tsx',
      selectedInstrument: { id: 'mine' }
    });
  });

  it('should load a saved instrument that has no index file, so one bad instrument cannot discard the rest', async () => {
    const files = [{ content: 'export default "mine";', name: 'main.ts' }];
    seedDatabase(files);
    const useAppStore = await loadStore();
    expect(useAppStore.getState()).toMatchObject({ files, indexFilename: null, openFilenames: [] });
  });

  it('should give a saved instrument without a label one, so a bad share link opened in an earlier version cannot crash every load', async () => {
    const files = [{ content: 'export default "mine";', name: 'index.ts' }];
    seedDatabase(files, { label: null });
    const useAppStore = await loadStore();
    expect(useAppStore.getState()).toMatchObject({
      instruments: [{ id: 'default' }, { files, id: 'mine', label: 'Unlabeled' }],
      selectedInstrument: { id: 'mine', label: 'Unlabeled' }
    });
  });

  it('should open the default instrument when nothing has been saved', async () => {
    const useAppStore = await loadStore();
    expect(useAppStore.getState()).toMatchObject({
      files: [{ content: 'export default "template";', name: 'index.ts' }],
      openFilenames: ['index.ts'],
      selectedInstrument: { id: 'default' }
    });
  });

  it('should write nothing while it loads, so closing the tab before the editor appears loses nothing', async () => {
    seedDatabase([{ content: 'export default "mine";', name: 'index.ts' }]);
    await loadStore();
    expect(idb.set).not.toHaveBeenCalled();
  });

  it('should save changes made after loading', async () => {
    seedDatabase([{ content: 'export default "mine";', name: 'index.ts' }]);
    const useAppStore = await loadStore();
    useAppStore.getState().updateSettings({ refreshInterval: 1000 });
    expect(JSON.parse(database.get('app')!)).toMatchObject({
      state: { selectedInstrument: { id: 'mine' }, settings: { refreshInterval: 1000 } }
    });
  });

  it("should store only the saved instruments and the selected instrument's id, since every change rewrites what is stored", async () => {
    const files = [{ content: 'export default "mine";', name: 'index.ts' }];
    seedDatabase(files);
    const useAppStore = await loadStore();
    useAppStore.getState().updateSettings({ refreshInterval: 1000 });
    expect(JSON.parse(database.get('app')!)).toEqual({
      state: {
        instruments: [{ category: 'Saved', files, id: 'mine', kind: null, label: 'Mine' }],
        selectedInstrument: { id: 'mine' },
        settings: { refreshInterval: 1000 }
      },
      version: 1
    });
  });

  it('should open a newly saved instrument again after a reload', async () => {
    const useAppStore = await loadStore();
    const { addInstrument, setSelectedInstrument } = useAppStore.getState();
    addInstrument({ category: 'Saved', files: [], id: 'new', kind: null, label: 'New' });
    setSelectedInstrument('new');
    vi.resetModules();
    const reloadedStore = await loadStore();
    expect(reloadedStore.getState().selectedInstrument).toMatchObject({ id: 'new', label: 'New' });
  });

  describe('when the saved data cannot be read', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockReturnValue();
      database.set('app', '{"state":');
    });

    it('should leave the saved data as it is, so it can still be recovered', async () => {
      const useAppStore = await loadStore();
      useAppStore.getState().updateSettings({ refreshInterval: 1000 });
      expect(database.get('app')).toBe('{"state":');
    });

    it('should save again once the user deletes the saved data, which leaves nothing to protect', async () => {
      const { resetSavedData, useAppStore } = await import('@/store');
      await resetSavedData({ isLoginKept: true });
      useAppStore.getState().updateSettings({ refreshInterval: 1000 });
      expect(JSON.parse(database.get('app')!)).toMatchObject({ state: { settings: { refreshInterval: 1000 } } });
    });

    it('should still leave it as it is after a deletion that the browser refused', async () => {
      const { resetSavedData, useAppStore } = await import('@/store');
      idb.del.mockRejectedValueOnce(new Error('Refused'));
      await expect(resetSavedData({ isLoginKept: true })).rejects.toThrow('Refused');
      useAppStore.getState().updateSettings({ refreshInterval: 1000 });
      expect(database.get('app')).toBe('{"state":');
    });

    it('should open the default instrument and tell the user that nothing will be saved', async () => {
      const useAppStore = await loadStore();
      expect(useAppStore.getState().openFilenames).toEqual(['index.ts']);
      expect(useNotificationsStore.getState().notifications).toMatchObject([
        { message: expect.stringContaining('could not be loaded'), type: 'error' }
      ]);
    });
  });
});
