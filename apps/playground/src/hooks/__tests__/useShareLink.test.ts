// @vitest-environment happy-dom

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { encodeShareURL } from '@opendatacapture/playground-url';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { useShareLink } from '../useShareLink';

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

const { href: linkToA } = encodeShareURL({
  files: [{ content: 'export default "a";', name: 'index.ts' }],
  label: 'A'
});

describe('useShareLink', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    useAppStore.getState().resetInstruments();
    useNotificationsStore.setState({ notifications: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('should open the instrument the link carries', async () => {
    renderHook(() => useShareLink(linkToA));
    await waitFor(() => expect(useAppStore.getState().selectedInstrument).toMatchObject({ label: 'A' }));
  });

  it('should tell the user when the link has been cut off, rather than leave them on another instrument', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    renderHook(() => useShareLink(linkToA.slice(0, linkToA.indexOf('&label='))));
    await waitFor(() => {
      expect(useNotificationsStore.getState().notifications).toMatchObject([
        { message: expect.stringContaining('could not be opened'), type: 'error' }
      ]);
    });
    expect(useAppStore.getState().instruments).toHaveLength(1);
  });
});
