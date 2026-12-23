import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSavedSubjectNamesQuery } from '../useSavedSubjectNamesQuery';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false) }));

vi.mock('axios', () => ({ default: mockAxios }));

const renderSavedNamesQuery = (isEnabled: boolean) => {
  // The app's client throws query errors to the error boundary by default.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
  return renderHook(() => useSavedSubjectNamesQuery({ isEnabled }), { wrapper });
};

describe('useSavedSubjectNamesQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.get.mockResolvedValue({ data: { subjectCount: 3 } });
  });

  it('should request the summary and parse it at the boundary', async () => {
    const { result } = renderSavedNamesQuery(true);
    await waitFor(() => expect(result.current.data).toStrictEqual({ subjectCount: 3 }));
    expect(mockAxios.get).toHaveBeenCalledWith('/v1/subjects/identification/saved-names');
  });

  it('should keep a failure from the error boundary, which would discard the edits around it', async () => {
    mockAxios.get.mockRejectedValue(new Error('Network Error'));
    const { result } = renderSavedNamesQuery(true);
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('should not count anything while no names are about to be deleted', () => {
    renderSavedNamesQuery(false);
    expect(mockAxios.get).not.toHaveBeenCalled();
  });
});
