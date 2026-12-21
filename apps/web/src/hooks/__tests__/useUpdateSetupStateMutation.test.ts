import type { PropsWithChildren, ReactNode } from 'react';
import { Component, createElement } from 'react';

import type { $UpdateSetupStateData, SetupState } from '@opendatacapture/schemas/setup';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETUP_STATE_QUERY_KEY, useSetupStateQuery } from '../useSetupStateQuery';
import { useUpdateSetupStateMutation } from '../useUpdateSetupStateMutation';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification }))
}));

class ErrorBoundary extends Component<{ children: ReactNode; onError: (error: unknown) => void }, { failed: boolean }> {
  override state = { failed: false };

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

// The app default is `throwOnError: true`; mirroring it shows whether the hook keeps or overrides it.
function renderSetupStateMutation(...args: Parameters<typeof useUpdateSetupStateMutation>) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, throwOnError: true } } });
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
  const onError = vi.fn();
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(ErrorBoundary, { children, onError })
    );
  };
  return { ...renderHook(() => useUpdateSetupStateMutation(...args), { wrapper }), invalidateQueries, onError };
}

const STORED_SETUP_STATE: SetupState = {
  activeLanguages: ['en', 'fr'],
  branding: { enableBranding: false },
  displayTimeZone: 'UTC',
  isDemo: false,
  isGatewayEnabled: true,
  isMailEnabled: false,
  isSetup: true,
  release: { buildTime: 0, type: 'production', version: '1.0.0' },
  seriesCompletionAnimation: 'confetti',
  tableColorMode: 'tags',
  uptime: 0
};

/** Renders the mutation beside the setup state every page reads, which the server answers with as stored. */
function renderLoadedSetupState() {
  mockAxios.get.mockResolvedValue({ data: STORED_SETUP_STATE });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData([SETUP_STATE_QUERY_KEY], STORED_SETUP_STATE);
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
  const { result } = renderHook(
    () => ({
      mutate: useUpdateSetupStateMutation({ throwOnError: false }).mutate,
      setupState: useSetupStateQuery().data
    }),
    { wrapper }
  );
  // React Query notifies observers on a zero-delay timeout, which only a fake clock is sure to have run.
  const flush = (action: () => void) => {
    return act(async () => {
      action();
      await vi.advanceTimersByTimeAsync(0);
    });
  };
  return {
    flush,
    queryClient,
    result,
    update: (data: $UpdateSetupStateData) => flush(() => result.current.mutate(data))
  };
}

function holdNextSave() {
  const save = Promise.withResolvers<object>();
  mockAxios.patch.mockReturnValueOnce(save.promise);
  return save;
}

const sentUpdates = () => mockAxios.patch.mock.calls.map(([, data]) => data as $UpdateSetupStateData);

describe('useUpdateSetupStateMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.patch.mockResolvedValue({ data: {} });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should save the setup state and refresh it, so every page reads the new settings', async () => {
    const { invalidateQueries, result } = renderSetupStateMutation();
    await result.current.mutateAsync({ isExperimentalFeaturesEnabled: true });
    expect(mockAxios.patch).toHaveBeenCalledWith('/v1/setup', { isExperimentalFeaturesEnabled: true });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['setup-state'] });
  });

  it('should raise no toast unless the caller asks for one, so an autosave stays quiet', async () => {
    const { result } = renderSetupStateMutation();
    await result.current.mutateAsync({ isExperimentalFeaturesEnabled: true });
    expect(addNotification).not.toHaveBeenCalled();
  });

  it('should raise the success toast the caller supplied', async () => {
    const { result } = renderSetupStateMutation({ successNotification: { message: 'Saved', title: 'Settings' } });
    await result.current.mutateAsync({ isExperimentalFeaturesEnabled: true });
    expect(addNotification).toHaveBeenCalledWith({ message: 'Saved', title: 'Settings', type: 'success' });
  });

  it('should hand a failure to the error boundary by default, as the app does for a submitted form', async () => {
    mockAxios.patch.mockRejectedValueOnce(new Error('Forbidden'));
    const { onError, result } = renderSetupStateMutation();
    act(() => result.current.mutate({ isExperimentalFeaturesEnabled: true }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error('Forbidden')));
  });

  it('should keep a failure on the page for a caller that opts out, so an autosave can show it beside the control', async () => {
    mockAxios.patch.mockRejectedValueOnce(new Error('Forbidden'));
    const { onError, result } = renderSetupStateMutation({ throwOnError: false });
    act(() => result.current.mutate({ isExperimentalFeaturesEnabled: true }));
    await waitFor(() => expect(result.current.error).toStrictEqual(new Error('Forbidden')));
    expect(onError).not.toHaveBeenCalled();
  });

  describe('on a page that has loaded the setup state', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should show a change before it is saved, so another made in the meantime builds on it', async () => {
      holdNextSave();
      const { result, update } = renderLoadedSetupState();
      await update({ activeLanguages: ['en', 'es', 'fr'] });
      expect(result.current.setupState).toStrictEqual({
        ...STORED_SETUP_STATE,
        activeLanguages: ['en', 'es', 'fr']
      });
    });

    it('should hold a save until the one before it completes, so the last change made is the one stored', async () => {
      const first = holdNextSave();
      const { flush, update } = renderLoadedSetupState();
      await update({ tableColorMode: 'text' });
      await update({ tableColorMode: 'none' });
      expect(sentUpdates()).toStrictEqual([{ tableColorMode: 'text' }]);
      await flush(() => first.resolve({}));
      expect(sentUpdates()).toStrictEqual([{ tableColorMode: 'text' }, { tableColorMode: 'none' }]);
    });

    it('should not refetch while a save is queued, so the queued change stays on the page', async () => {
      const [first, second] = [holdNextSave(), holdNextSave()];
      const { flush, update } = renderLoadedSetupState();
      await update({ tableColorMode: 'text' });
      await update({ displayTimeZone: 'local' });
      await flush(() => first.resolve({}));
      expect(mockAxios.get).not.toHaveBeenCalled();
      await flush(() => second.resolve({}));
      expect(mockAxios.get).toHaveBeenCalledOnce();
    });

    it('should go back to the stored settings when overlapping saves fail, even if the refetch fails too', async () => {
      const [first, second] = [holdNextSave(), holdNextSave()];
      const { flush, result, update } = renderLoadedSetupState();
      mockAxios.get.mockRejectedValue(new Error('Unreachable'));
      await update({ tableColorMode: 'text' });
      await update({ tableColorMode: 'none' });
      await flush(() => first.reject(new Error('Unreachable')));
      await flush(() => second.reject(new Error('Unreachable')));
      expect(result.current.setupState).toStrictEqual(STORED_SETUP_STATE);
    });

    it('should keep a change that was saved when one made after it fails', async () => {
      const [first, second] = [holdNextSave(), holdNextSave()];
      const { flush, result, update } = renderLoadedSetupState();
      mockAxios.get.mockRejectedValue(new Error('Unreachable'));
      await update({ tableColorMode: 'text' });
      await update({ displayTimeZone: 'local' });
      await flush(() => first.resolve({}));
      await flush(() => second.reject(new Error('Unreachable')));
      expect(result.current.setupState).toStrictEqual({ ...STORED_SETUP_STATE, tableColorMode: 'text' });
    });

    it('should show what the server holds after a failed save, in case the save was stored regardless', async () => {
      const save = holdNextSave();
      const { flush, result, update } = renderLoadedSetupState();
      mockAxios.get.mockResolvedValue({ data: { ...STORED_SETUP_STATE, tableColorMode: 'text' } });
      await update({ tableColorMode: 'text' });
      await flush(() => save.reject(new Error('Timeout')));
      expect(result.current.setupState.tableColorMode).toBe('text');
    });

    it('should drop a refetch already in flight, so its older answer does not undo the change', async () => {
      holdNextSave();
      const { flush, queryClient, result, update } = renderLoadedSetupState();
      const refetch = Promise.withResolvers<{ data: SetupState }>();
      mockAxios.get.mockReturnValueOnce(refetch.promise);
      void queryClient.invalidateQueries({ queryKey: [SETUP_STATE_QUERY_KEY] });
      await update({ tableColorMode: 'text' });
      await flush(() => refetch.resolve({ data: STORED_SETUP_STATE }));
      expect(result.current.setupState.tableColorMode).toBe('text');
    });

    it('should leave the branding as stored until the refetch, which is what reloads the login page editor', async () => {
      holdNextSave();
      const { result, update } = renderLoadedSetupState();
      await update({ branding: { enableBranding: true } });
      expect(result.current.setupState).toBe(STORED_SETUP_STATE);
    });
  });
});
