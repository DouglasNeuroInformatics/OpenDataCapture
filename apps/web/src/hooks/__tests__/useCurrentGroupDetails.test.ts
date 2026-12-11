import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCurrentGroupDetails } from '../useCurrentGroupDetails';

const mocks = vi.hoisted(() => ({
  axios: { get: vi.fn(), isAxiosError: vi.fn(() => false) },
  store: { currentGroup: null as null | { id: string } }
}));

vi.mock('axios', () => ({ default: mocks.axios }));
vi.mock('@/store', () => ({
  useAppStore: (selector: (store: typeof mocks.store) => unknown) => selector(mocks.store)
}));

const group = {
  accessibleInstrumentIds: ['instrument-1'],
  createdAt: '2026-01-01T00:00:00.000Z',
  id: 'group-1',
  instrumentRepoIds: [],
  name: 'Group One',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
  subjectIds: [],
  type: 'CLINICAL',
  updatedAt: '2026-01-02T00:00:00.000Z',
  userIds: []
};

/** An executor that never settles, for a read still in flight. */
const neverSettle = () => undefined;

function renderCurrentGroupDetails() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return renderHook(() => useCurrentGroupDetails(), { wrapper });
}

describe('useCurrentGroupDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.store.currentGroup = { id: 'group-1' };
    mocks.axios.get.mockResolvedValue({ data: group });
  });

  it('should read the group being worked in from the API, which holds what the token leaves out', async () => {
    const { result } = renderCurrentGroupDetails();
    await waitFor(() => expect(result.current).toMatchObject({ accessibleInstrumentIds: ['instrument-1'] }));
    expect(mocks.axios.get).toHaveBeenCalledWith('/v1/groups/group-1');
  });

  it('should be undefined while the group loads, so no caller takes it for no group', () => {
    mocks.axios.get.mockReturnValue(new Promise(neverSettle));
    expect(renderCurrentGroupDetails().result.current).toBeUndefined();
  });

  it('should be null when no group is selected, and read nothing', () => {
    mocks.store.currentGroup = null;
    expect(renderCurrentGroupDetails().result.current).toBeNull();
    expect(mocks.axios.get).not.toHaveBeenCalled();
  });
});
