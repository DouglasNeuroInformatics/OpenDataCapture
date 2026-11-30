import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDeleteInstrumentRepoMutation } from '../useDeleteInstrumentRepoMutation';

const mockAxios = vi.hoisted(() => ({
  delete: vi.fn(),
  isAxiosError: vi.fn((error: unknown) => typeof error === 'object' && error !== null && 'response' in error)
}));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification })),
  useTranslation: vi.fn(() => ({
    t: (value: string | { en: string }) => (typeof value === 'string' ? value : value.en)
  }))
}));

function renderDeleteMutation() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, throwOnError: true } } });
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return { ...renderHook(() => useDeleteInstrumentRepoMutation(), { wrapper }), invalidateQueries };
}

describe('useDeleteInstrumentRepoMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.delete.mockResolvedValue({ data: {} });
  });

  it('should delete the repository and suppress the default error toast, since the hook reports failures itself', async () => {
    const { result } = renderDeleteMutation();
    await result.current.mutateAsync({ id: 'repo-1' });
    expect(mockAxios.delete).toHaveBeenCalledWith('/v1/instrument-repos/repo-1', {
      meta: { disableDefaultErrorNotification: true }
    });
  });

  it('should announce success once the repository is deleted', async () => {
    const { result } = renderDeleteMutation();
    await result.current.mutateAsync({ id: 'repo-1' });
    expect(addNotification).toHaveBeenCalledWith({ type: 'success' });
  });

  it('should refresh both the repository and instrument lists, so reconciled instruments are shown', async () => {
    const { invalidateQueries, result } = renderDeleteMutation();
    await result.current.mutateAsync({ id: 'repo-1' });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['instrument-repos'] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['instrument-info'] });
  });

  it("should show the server's reason when the deletion is refused", async () => {
    const serverError = { response: { data: { message: 'Repository is in use' } } };
    mockAxios.delete.mockRejectedValue(serverError);
    const { result } = renderDeleteMutation();
    await expect(result.current.mutateAsync({ id: 'repo-1' })).rejects.toBe(serverError);
    expect(addNotification).toHaveBeenCalledWith({ message: 'Repository is in use', type: 'error' });
  });

  it('should fall back to a generic message when the failure carries no reason', async () => {
    mockAxios.delete.mockRejectedValue(new Error('Network Error'));
    const { result } = renderDeleteMutation();
    await expect(result.current.mutateAsync({ id: 'repo-1' })).rejects.toThrow('Network Error');
    expect(addNotification).toHaveBeenCalledWith({ message: 'Failed to delete repository.', type: 'error' });
  });

  it('should report a rejection through its own notification without escaping to the route error boundary', async () => {
    mockAxios.delete.mockRejectedValueOnce(new Error('Network Error'));
    const { result } = renderDeleteMutation();
    result.current.mutate({ id: 'repo-1' });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(addNotification).toHaveBeenCalledWith({ message: 'Failed to delete repository.', type: 'error' });
  });
});
