import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGroupQuery } from '../useGroupQuery';

import type { UseGroupQueryOptions } from '../useGroupQuery';

const mockAxios = vi.hoisted(() => ({ get: vi.fn(), isAxiosError: vi.fn(() => false) }));

vi.mock('axios', () => ({ default: mockAxios }));

const group = {
  accessibleInstrumentIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  emailTemplates: [],
  id: 'group-1',
  instrumentRepoIds: [],
  name: 'Group One',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
  subjectIds: [],
  type: 'CLINICAL',
  updatedAt: '2026-01-02T00:00:00.000Z',
  userIds: []
};

function renderGroupQuery(groupId: null | string | undefined, options?: UseGroupQueryOptions) {
  // `throwOnError` mirrors `@/services/react-query`, whose default is what a caller passing no
  // options is entitled to inherit.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return { ...renderHook(() => useGroupQuery(groupId, options), { wrapper }), queryClient };
}

/** How the options the hook resolved against the client's defaults ended up, for a group read. */
function resolvedOptions(queryClient: QueryClient) {
  return queryClient.getQueryCache().find({ queryKey: ['group', 'group-1'] })!.observers[0]!.options;
}

describe('useGroupQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.get.mockResolvedValue({ data: group });
  });

  it('requests the group it was given', async () => {
    const { result } = renderGroupQuery('group-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockAxios.get).toHaveBeenCalledWith('/v1/groups/group-1');
  });

  it('caches under a group-scoped key', async () => {
    const { queryClient, result } = renderGroupQuery('group-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(['group', 'group-1'])).toMatchObject({ id: 'group-1' });
  });

  // A key written as `undefined` still overwrites the client's default, so forwarding an option the
  // caller never passed would quietly stop a failed group read from reaching the error boundary.
  it('should leave a caller that passes no options throwing on error, as every other query does', async () => {
    const { queryClient, result } = renderGroupQuery('group-1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(resolvedOptions(queryClient).throwOnError).toBe(true);
  });

  it('should let a page that only decorates itself with the group opt out of throwing', async () => {
    const { queryClient, result } = renderGroupQuery('group-1', { throwOnError: false });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(resolvedOptions(queryClient).throwOnError).toBe(false);
  });

  it.each([null, undefined])('does not request anything for the group id %s', (groupId) => {
    renderGroupQuery(groupId);
    expect(mockAxios.get).not.toHaveBeenCalled();
  });
});
