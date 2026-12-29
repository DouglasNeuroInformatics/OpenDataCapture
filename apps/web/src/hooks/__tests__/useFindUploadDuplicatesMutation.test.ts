import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import type { Json } from '@opendatacapture/runtime-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useFindUploadDuplicatesMutation } from '../useFindUploadDuplicatesMutation';

const mockAxios = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('axios', () => ({ default: mockAxios }));

const date = new Date('2026-02-01T00:00:00.000Z');

// The CSV upload page hands over parsed dates the `Json` type does not admit; the cast reproduces
// what that page sends.
const dataWithDate = { completedAt: date, score: 3 } as unknown as Json;

function renderFindDuplicatesMutation() {
  // As the app sets it, so that a hook that does not override it throws while rendering.
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, throwOnError: true } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return renderHook(() => useFindUploadDuplicatesMutation(), { wrapper });
}

describe('useFindUploadDuplicatesMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.post.mockResolvedValue({ data: { existingRowIndexes: [0] } });
  });

  it('should send the rows without the default timeout, since a large file can outlast it', async () => {
    const { result } = renderFindDuplicatesMutation();
    await result.current.mutateAsync({ instrumentId: 'instrument-1', records: [] });
    expect(mockAxios.post).toHaveBeenCalledWith(
      '/v1/instrument-records/upload/duplicates',
      { instrumentId: 'instrument-1', records: [] },
      { meta: { disableDefaultTimeout: true } }
    );
  });

  it('should tag dates inside row data as the upload does, so the API compares what it would store', async () => {
    const { result } = renderFindDuplicatesMutation();
    await result.current.mutateAsync({
      groupId: 'group-1',
      instrumentId: 'instrument-1',
      records: [{ data: dataWithDate, date, subjectId: 'subject-1' }]
    });
    expect(mockAxios.post.mock.lastCall?.[1]).toMatchObject({
      records: [
        { data: { completedAt: { __deserializedType: 'Date', __isSerializedType: true, value: date.toISOString() } } }
      ]
    });
  });

  it('should return the positions of the rows the group already holds', async () => {
    const { result } = renderFindDuplicatesMutation();
    await expect(result.current.mutateAsync({ instrumentId: 'instrument-1', records: [] })).resolves.toStrictEqual({
      existingRowIndexes: [0]
    });
  });

  it('should reject a response that is not a list of row positions', async () => {
    mockAxios.post.mockResolvedValue({ data: { existingRowIndexes: ['0'] } });
    const { result } = renderFindDuplicatesMutation();
    await expect(result.current.mutateAsync({ instrumentId: 'instrument-1', records: [] })).rejects.toThrow(
      'existingRowIndexes'
    );
  });

  it('should leave a failed request to the page, which would lose its error if the hook threw it while rendering', async () => {
    mockAxios.post.mockRejectedValue(new Error('Network Error'));
    const { result } = renderFindDuplicatesMutation();
    await expect(result.current.mutateAsync({ instrumentId: 'instrument-1', records: [] })).rejects.toThrow(
      'Network Error'
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
