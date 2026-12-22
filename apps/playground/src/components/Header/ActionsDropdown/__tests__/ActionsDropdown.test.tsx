// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ActionsDropdown } from '../ActionsDropdown';

vi.hoisted(() => {
  vi.stubGlobal('__APP_VERSION__', '0.0.0');
  vi.stubGlobal('__GITHUB_REPO_URL__', 'https://github.com/example/odc');
});

const store = vi.hoisted(() => ({
  state: {
    auth: null,
    editorErrors: [],
    revalidateToken: () => undefined,
    selectedInstrument: { category: 'Saved' },
    settings: { apiBaseUrl: 'https://example.org/api', refreshInterval: 1000 }
  }
}));

vi.mock('@/store', () => ({
  useAppStore: Object.assign(
    <TSelected,>(selector: (state: typeof store.state) => TSelected) => selector(store.state),
    { getState: () => store.state, subscribe: () => undefined }
  )
}));

// It reads the browser's storage estimate, which happy-dom does not provide.
vi.mock('../StorageUsageDialog', () => ({ StorageUsageDialog: () => null }));

const openDialog = async (name: string) => {
  const { container } = render(<ActionsDropdown />);
  // The menu and the dialogs are rendered in portals, so the container holds only the menu's button.
  const menuTrigger = container.querySelector('button')!;
  fireEvent.keyDown(menuTrigger, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name }));
  return { dialog: await screen.findByRole('dialog'), menuTrigger };
};

describe('ActionsDropdown', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(cleanup);

  it.each(['Login', 'User Settings'])('should focus the first field of the %s dialog when it opens', async (name) => {
    await openDialog(name);
    expect(document.activeElement).toBe(screen.getByLabelText('API Base URL'));
  });

  it('should focus the Upload Bundle dialog itself when it opens, so Enter does not upload', async () => {
    const { dialog } = await openDialog('Upload Bundle');
    expect(document.activeElement).toBe(dialog);
  });

  it.each(['Login', 'Upload Bundle', 'User Settings'])(
    'should return focus to the menu button when the %s dialog closes, since the menu item that opened it is gone',
    async (name) => {
      const { dialog, menuTrigger } = await openDialog(name);
      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(document.activeElement).toBe(menuTrigger));
    }
  );
});
