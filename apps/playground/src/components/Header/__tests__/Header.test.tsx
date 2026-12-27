// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { Header } from '../Header';

vi.hoisted(() => {
  vi.stubGlobal('__APP_VERSION__', '0.0.0');
  vi.stubGlobal('__GITHUB_REPO_URL__', 'https://github.com/example/odc');
});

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

// It reads the browser's storage estimate, which happy-dom does not provide.
vi.mock('../ActionsDropdown/StorageUsageDialog', () => ({ StorageUsageDialog: () => null }));

describe('Header', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  afterEach(cleanup);

  it.each(['Save', 'Create New Instrument', 'Share', 'Download Archive', 'Upload Archive', 'Refresh', 'More Actions'])(
    'should name the %s button, which shows only an icon',
    (name) => {
      render(<Header />);
      expect(screen.getByRole('button', { name })).toBeDefined();
    }
  );
});
