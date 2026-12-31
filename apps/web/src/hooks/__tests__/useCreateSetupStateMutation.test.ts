import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import type { $InitAppOptions } from '@opendatacapture/schemas/setup';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCreateSetupStateMutation } from '../useCreateSetupStateMutation';

const mockAxios = vi.hoisted(() => ({ post: vi.fn() }));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('axios', async (importOriginal) => ({
  ...(await importOriginal<typeof import('axios')>()),
  default: mockAxios
}));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification }))
}));

const OPTIONS: $InitAppOptions = {
  admin: { firstName: 'Ada', lastName: 'Lovelace', password: 'correct horse battery staple', username: 'ada' },
  enableExperimentalFeatures: false,
  initDemo: true,
  setupToken: 'token'
};

function renderSetupMutation() {
  // The app's own default, so a rejection that is not kept away from the error boundary throws.
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, throwOnError: true } } });
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return { ...renderHook(() => useCreateSetupStateMutation(), { wrapper }), invalidateQueries };
}

describe('useCreateSetupStateMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.post.mockResolvedValue({ data: {} });
  });

  it('should lift the default timeout, since seeding a demo instance can outlast it', async () => {
    const { result } = renderSetupMutation();
    await result.current.mutateAsync(OPTIONS);
    expect(mockAxios.post).toHaveBeenCalledWith('/v1/setup', OPTIONS, {
      meta: expect.objectContaining({ disableDefaultTimeout: true })
    });
  });

  it('should leave a refused setup token to the page, which keeps what was entered', async () => {
    const refusal = new AxiosError('Forbidden', undefined, undefined, undefined, {
      data: { code: 'SETUP_TOKEN_INCORRECT' },
      status: 403
    } as AxiosResponse);
    mockAxios.post.mockRejectedValue(refusal);
    const { result } = renderSetupMutation();
    act(() => result.current.mutate(OPTIONS));
    await waitFor(() => expect(result.current.isError).toBe(true));
    const [, , { meta }] = mockAxios.post.mock.lastCall!;
    expect(meta.disableDefaultErrorNotification(refusal)).toBe(true);
  });

  it('should report any other failure as every request does, since the page does not', async () => {
    const failure = new AxiosError('Network Error');
    mockAxios.post.mockRejectedValue(failure);
    const { result } = renderSetupMutation();
    // With no boundary around the hook, what it throws while rendering is rethrown by `act`.
    const render = act(async () => {
      result.current.mutate(OPTIONS);
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });
    await expect(render).rejects.toBe(failure);
    const [, , { meta }] = mockAxios.post.mock.lastCall!;
    expect(meta.disableDefaultErrorNotification(failure)).toBe(false);
  });

  it('should announce success once the instance is set up', async () => {
    const { result } = renderSetupMutation();
    await result.current.mutateAsync(OPTIONS);
    expect(addNotification).toHaveBeenCalledWith({ type: 'success' });
  });

  it('should refresh the setup state before settling, so the setup page is not shown again', async () => {
    const { invalidateQueries, result } = renderSetupMutation();
    const { promise: refresh, resolve: finishRefresh } = Promise.withResolvers<void>();
    invalidateQueries.mockReturnValue(refresh);
    const onSettled = vi.fn();
    const mutation = result.current.mutateAsync(OPTIONS).then(onSettled);
    await vi.waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['setup-state'] }));
    expect(onSettled).not.toHaveBeenCalled();
    finishRefresh();
    await mutation;
    expect(onSettled).toHaveBeenCalled();
  });
});
