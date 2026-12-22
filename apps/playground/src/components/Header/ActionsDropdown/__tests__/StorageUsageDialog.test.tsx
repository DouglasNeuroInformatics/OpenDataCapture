// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { CoreProvider } from '@douglasneuroinformatics/libui/providers';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { StorageUsageDialog } from '../StorageUsageDialog';

const database = vi.hoisted(() => new Map<string, string>());

vi.mock('idb-keyval', () => ({
  del: (key: string) => Promise.resolve(void database.delete(key)),
  get: (key: string) => Promise.resolve(database.get(key)),
  set: (key: string, value: string) => Promise.resolve(void database.set(key, value))
}));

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
    addInstrument({ category: 'Saved', files: [], id: 'mine', kind: null, label: 'Mine' });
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
    await waitFor(() => expect(useAppStore.getState().auth).toBeNull());
    updateSettings({ refreshInterval: 500 });
    const { state } = JSON.parse(database.get('app')!) as { state: object };
    expect(state).toEqual({
      instruments: [expect.objectContaining({ id: 'default' })],
      selectedInstrument: expect.objectContaining({ id: 'default' }),
      settings: { refreshInterval: 500 }
    });
  });
});
