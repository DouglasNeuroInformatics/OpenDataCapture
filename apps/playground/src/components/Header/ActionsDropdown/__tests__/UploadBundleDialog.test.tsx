// @vitest-environment happy-dom

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { bundle } from '@opendatacapture/instrument-bundler';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';

import { UploadBundleDialog } from '../UploadBundleDialog';

const mocks = vi.hoisted(() => ({
  bundle: vi.fn<typeof bundle>(),
  post: vi.fn<(url: string, body: { bundle: string }) => Promise<{ status: number; statusText: string }>>()
}));

vi.mock('@opendatacapture/instrument-bundler', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opendatacapture/instrument-bundler')>()),
  bundle: mocks.bundle
}));

vi.mock('axios', () => ({ default: { post: mocks.post }, isAxiosError: () => false }));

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

const { login, setTranspilerState, updateFile } = useAppStore.getState();

const clickUpload = () => fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

describe('UploadBundleDialog', () => {
  const setIsOpen = vi.fn();

  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState(useAppStore.getInitialState(), true);
    useNotificationsStore.setState({ notifications: [] });
    login(`header.${btoa(JSON.stringify({ username: 'admin' }))}.signature`);
    mocks.bundle.mockImplementation(({ inputs }) => Promise.resolve(`bundle of ${String(inputs[0]!.content)}`));
    mocks.post.mockResolvedValue({ status: 201, statusText: 'Created' });
    render(<UploadBundleDialog isOpen setIsOpen={setIsOpen} onLoginRequired={() => undefined} />);
  });

  afterEach(cleanup);

  it("should upload the code in the editor, not the preview's last build, which can be of older code or another instrument", async () => {
    act(() => {
      setTranspilerState({ bundle: 'bundle of an older version', status: 'built' });
      updateFile('index.ts', { content: 'export default { edited: true };' });
    });
    clickUpload();
    await waitFor(() => expect(setIsOpen).toHaveBeenCalledExactlyOnceWith(false));
    expect(mocks.post.mock.calls.map(([, body]) => body)).toEqual([
      { bundle: 'bundle of export default { edited: true };' }
    ]);
  });

  it('should upload nothing and say so when the code does not compile', async () => {
    vi.spyOn(console, 'error').mockReturnValueOnce();
    mocks.bundle.mockRejectedValue(new Error('Unexpected token'));
    clickUpload();
    await waitFor(() => expect(setIsOpen).toHaveBeenCalledExactlyOnceWith(false));
    expect(mocks.post).not.toHaveBeenCalled();
    expect(useNotificationsStore.getState().notifications).toMatchObject([
      { message: 'Upload Failed: Transpilation Error', type: 'error' }
    ]);
  });

  it('should upload once when Upload is clicked again while the code compiles', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    mocks.bundle.mockReturnValue(promise);
    clickUpload();
    clickUpload();
    resolve('bundle');
    await waitFor(() => expect(setIsOpen).toHaveBeenCalledOnce());
    expect(mocks.post).toHaveBeenCalledOnce();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Upload' }).disabled).toBe(false);
  });
});
