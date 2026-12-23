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

function createLink(label: string) {
  return encodeShareURL({ files: [{ content: `export default "${label}";`, name: 'index.ts' }], label }).href;
}

const linkToA = createLink('A');
const linkToB = createLink('B');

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

  it('should keep the instrument of an earlier link, with the edits saved to it, when another link is opened and closed', async () => {
    const editedFiles = [{ content: 'export default "edited";', name: 'index.ts' }];
    const { rerender } = renderHook(({ href }) => useShareLink(href), { initialProps: { href: linkToA } });
    await waitFor(() => expect(useAppStore.getState().selectedInstrument).toMatchObject({ label: 'A' }));
    useAppStore.getState().updateSelectedInstrument({ files: editedFiles });
    rerender({ href: linkToB });
    await waitFor(() => expect(useAppStore.getState().selectedInstrument).toMatchObject({ label: 'B' }));
    expect(useAppStore.getState().instruments).toMatchObject([
      { id: 'default' },
      { files: editedFiles, label: 'A' },
      { label: 'B' }
    ]);
    rerender({ href: linkToA });
    await waitFor(() => expect(useAppStore.getState().files).toEqual(editedFiles));
    expect(useAppStore.getState().instruments).toHaveLength(3);
  });

  it('should ignore a link that another one replaces before it is read, so the last link opened is the one shown', async () => {
    const { rerender } = renderHook(({ href }) => useShareLink(href), { initialProps: { href: linkToA } });
    rerender({ href: linkToB });
    await waitFor(() => expect(useAppStore.getState().selectedInstrument).toMatchObject({ label: 'B' }));
    expect(useAppStore.getState().instruments).toMatchObject([{ id: 'default' }, { label: 'B' }]);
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
