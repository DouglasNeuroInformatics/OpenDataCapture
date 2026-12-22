import { Component, createElement } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';

import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInstrumentBundle } from '../useInstrumentBundle';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false) }));
const store = vi.hoisted(() => ({ currentGroup: { id: 'group-1' } }));

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector) => selector(store))
}));

class ErrorBoundary extends Component<{ children: ReactNode; onError: (error: unknown) => void }, { failed: boolean }> {
  override readonly state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

const createQueryClient = () => {
  return new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true } } });
};

function renderBundleQuery(
  id: null | string,
  {
    onError = vi.fn(),
    options,
    queryClient = createQueryClient()
  }: {
    onError?: (error: unknown) => void;
    options?: Parameters<typeof useInstrumentBundle>[1];
    queryClient?: QueryClient;
  } = {}
) {
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, {
      children: createElement(ErrorBoundary, { children, onError }),
      client: queryClient
    });
  };
  return { ...renderHook(() => useInstrumentBundle(id, options), { wrapper }), queryClient };
}

describe('useInstrumentBundle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.currentGroup = { id: 'group-1' };
    mockAxios.get.mockResolvedValue({ data: { bundle: '__BUNDLE__', id: 'instrument-1', kind: 'FORM' } });
  });

  it('requests the bundle for the currently selected group', async () => {
    const { result } = renderBundleQuery('instrument-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockAxios.get).toHaveBeenCalledWith('/v1/instruments/bundle/instrument-1', {
      meta: { disableDefaultErrorNotification: false },
      params: { groupId: 'group-1' }
    });
  });

  // A series resolves different constituent bundles depending on which group is asking, so the cache
  // entry has to be keyed by group as well as by instrument id.
  it('caches the bundle under a group-scoped key', async () => {
    const { queryClient, result } = renderBundleQuery('instrument-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(['instrument-bundle', 'group-1', 'instrument-1', { throwOnError: true }])).toEqual({
      bundle: '__BUNDLE__',
      id: 'instrument-1',
      kind: 'FORM'
    });
  });

  // A clinician switching between the app and another program mid-instrument would otherwise
  // re-download a bundle of many megabytes, and a refetch that failed would hand the open instrument,
  // and everything entered into it, to the route error boundary.
  it('does not refetch the bundle when the window regains focus', async () => {
    const { result } = renderBundleQuery('instrument-1');
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    focusManager.setFocused(false);
    focusManager.setFocused(true);
    // React Query resumes paused mutations before it revisits the queries, so a refetch would arrive
    // some ticks after the focus event rather than during it.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });

    expect(mockAxios.get).toHaveBeenCalledOnce();
  });

  it('does not request anything until an instrument is selected', () => {
    renderBundleQuery(null);
    expect(mockAxios.get).not.toHaveBeenCalled();
  });

  describe('when the request fails', () => {
    beforeEach(() => {
      mockAxios.get.mockRejectedValue(new Error('Unavailable'));
    });

    afterEach(() => {
      cleanup();
      vi.restoreAllMocks();
    });

    it('should throw to the error boundary by default, since a page has nothing to show without its instrument', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onError = vi.fn();
      renderBundleQuery('instrument-1', { onError });
      await waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'Unavailable' })));
    });

    it('should report the failure to a caller that shows it, without the notification that would repeat it', async () => {
      const { result } = renderBundleQuery('instrument-1', { options: { throwOnError: false } });
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(mockAxios.get).toHaveBeenCalledWith('/v1/instruments/bundle/instrument-1', {
        meta: { disableDefaultErrorNotification: true },
        params: { groupId: 'group-1' }
      });
    });

    it('should request the bundle again for a page opened after a failed preview, rather than throw that failure', async () => {
      const preview = renderBundleQuery('instrument-1', { options: { throwOnError: false } });
      await waitFor(() => expect(preview.result.current.isError).toBe(true));
      preview.unmount();

      mockAxios.get.mockResolvedValue({ data: { bundle: '__BUNDLE__', id: 'instrument-1', kind: 'FORM' } });
      const { result } = renderBundleQuery('instrument-1', { queryClient: preview.queryClient });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
    });
  });
});
