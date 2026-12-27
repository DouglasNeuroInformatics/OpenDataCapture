// @vitest-environment happy-dom

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { RestoreDefaultsDialog } from '../RestoreDefaultsDialog';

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

const { addInstrument, login, updateSettings } = useAppStore.getState();

describe('RestoreDefaultsDialog', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState(), true);
    useNotificationsStore.setState({ notifications: [] });
    addInstrument({ category: 'Saved', files: [], id: 'mine', kind: null, label: 'Mine' });
    updateSettings({ refreshInterval: 500 });
    login(accessToken);
    render(<RestoreDefaultsDialog isOpen setIsOpen={() => undefined} />);
  });

  afterEach(cleanup);

  it('should restore the instruments and settings but keep the login, in memory and in what is saved', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'success' }]));
    expect(useAppStore.getState()).toMatchObject({
      auth: { accessToken },
      instruments: [{ id: 'default' }],
      settings: { refreshInterval: 2000 }
    });
    expect(JSON.parse(database.get('app')!)).toMatchObject({
      state: { _accessToken: accessToken, instruments: [], settings: { refreshInterval: 2000 } }
    });
  });

  it('should report a failure and keep everything as it was when the browser refuses to delete the data', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    idb.del.mockRejectedValueOnce(new Error('Refused'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(useNotificationsStore.getState().notifications).toMatchObject([{ type: 'error' }]));
    expect(useAppStore.getState().instruments).toHaveLength(2);
    expect(database.get('app')).toContain('"Mine"');
  });
});
