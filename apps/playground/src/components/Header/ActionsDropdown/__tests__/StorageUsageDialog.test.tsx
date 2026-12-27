// @vitest-environment happy-dom

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { CoreProvider } from '@douglasneuroinformatics/libui/providers';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { StorageUsageDialog } from '../StorageUsageDialog';

const database = vi.hoisted(() => new Map<string, string>());

const idb = vi.hoisted(() => ({
  del: vi.fn((key: string) => Promise.resolve(void database.delete(key))),
  get: (key: string) => Promise.resolve(database.get(key)),
  set: vi.fn((key: string, value: string) => Promise.resolve(void database.set(key, value)))
}));

vi.mock('idb-keyval', () => idb);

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

const accessToken = `header.${btoa(JSON.stringify({ username: 'admin' }))}.signature`;

const { addInstrument, login, setSelectedInstrument, updateSettings } = useAppStore.getState();

describe('StorageUsageDialog', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    vi.stubGlobal('navigator', { ...navigator, storage: { estimate: () => Promise.resolve({}) } });
  });

  beforeEach(async () => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useNotificationsStore.setState({ notifications: [] });
    addInstrument({
      category: 'Saved',
      files: [{ content: '', name: 'index.tsx' }],
      id: 'mine',
      kind: null,
      label: 'Mine'
    });
    setSelectedInstrument('mine');
    updateSettings({ apiBaseUrl: 'https://example.org/api' });
    login(accessToken);
    const setIsOpen = vi.fn();
    render(
      <CoreProvider>
        <StorageUsageDialog isOpen setIsOpen={setIsOpen} />
      </CoreProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Drop Database (Irreversible)' }));
    expect(setIsOpen).toHaveBeenCalledExactlyOnceWith(false);
    await screen.findByText('Are you absolutely sure?');
  });

  afterEach(cleanup);

  it('should delete nothing until the user confirms', () => {
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(useAppStore.getState().auth?.accessToken).toBe(accessToken);
    expect(database.get('app')).toContain('"Mine"');
  });

  it('should also clear what is in memory, so the next change does not save the deleted data again', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'success' }]));
    const { files, indexFilename, openFilenames, selectedFilename, selectedInstrument } = useAppStore.getInitialState();
    expect(useAppStore.getState()).toMatchObject({
      auth: null,
      files,
      indexFilename,
      openFilenames,
      selectedFilename,
      selectedInstrument
    });
    updateSettings({ refreshInterval: 500 });
    const { state } = JSON.parse(database.get('app')!) as { state: object };
    expect(state).toEqual({
      instruments: [],
      selectedInstrument: { id: 'default' },
      settings: { refreshInterval: 500 }
    });
  });

  it('should report a failure and keep everything as it was when the browser refuses to delete the data', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    idb.del.mockRejectedValueOnce(new Error('Refused'));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'error' }]));
    expect(useAppStore.getState()).toMatchObject({ auth: { accessToken }, selectedInstrument: { id: 'mine' } });
    expect(database.get('app')).toContain('"Mine"');
  });

  it('should report a failure when the browser refuses to save the defaults, since older data may still be there', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    idb.set.mockRejectedValueOnce(new Error('Refused'));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'error' }]));
  });

  it('should report nothing until the browser has confirmed the deletion', async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    idb.del.mockReturnValueOnce(promise);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    expect(useAppStore.getState().auth?.accessToken).toBe(accessToken);
    expect(useNotificationsStore.getState().notifications).toEqual([]);
    resolve(undefined);
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'success' }]));
  });
});
