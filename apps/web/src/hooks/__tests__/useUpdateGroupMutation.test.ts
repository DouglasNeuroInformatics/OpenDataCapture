import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useUpdateGroupMutation } from '../useUpdateGroupMutation';

const mockAxios = vi.hoisted(() => ({ isAxiosError: vi.fn(() => false), patch: vi.fn() }));
const addNotification = vi.hoisted(() => vi.fn());
const store = vi.hoisted((): { currentGroup: null | { id: string } } => ({ currentGroup: { id: 'group-1' } }));

vi.mock('axios', () => ({ default: mockAxios }));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification }))
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector: (store: unknown) => unknown) => selector(store))
}));

const group = {
  accessibleInstrumentIds: [],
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

function renderUpdateMutation() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return renderHook(() => useUpdateGroupMutation(), { wrapper });
}

describe('useUpdateGroupMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.patch.mockResolvedValue({ data: group });
    store.currentGroup = { id: 'group-1' };
  });

  // Every caller renders its own failure feedback, so the interceptor's generic toast would appear
  // alongside it as a double notification.
  it('should patch the currently selected group with the default error toast suppressed', async () => {
    const { result } = renderUpdateMutation();
    await result.current.mutateAsync({ name: 'Renamed' });
    expect(mockAxios.patch).toHaveBeenCalledWith(
      '/v1/groups/group-1',
      { name: 'Renamed' },
      { meta: { disableDefaultErrorNotification: true } }
    );
  });

  it('should resolve to the parsed group, so the caller reads dates rather than strings', async () => {
    const { result } = renderUpdateMutation();
    await expect(result.current.mutateAsync({ name: 'Renamed' })).resolves.toMatchObject({
      updatedAt: new Date('2026-01-02T00:00:00.000Z')
    });
  });

  it('should raise a success toast, so a save the caller does not report still shows', async () => {
    const { result } = renderUpdateMutation();
    await result.current.mutateAsync({ name: 'Renamed' });
    expect(addNotification).toHaveBeenCalledWith({ type: 'success' });
  });

  // Known defect: with no group selected the hook sends PATCH /v1/groups/undefined instead of
  // failing. Drop `.fails` once the hook refuses the update.
  it.fails('should refuse to patch when no group is selected, so no request reaches /v1/groups/undefined', async () => {
    store.currentGroup = null;
    const { result } = renderUpdateMutation();
    await expect(result.current.mutateAsync({ name: 'Renamed' })).rejects.toThrow(/group/i);
    expect(mockAxios.patch).not.toHaveBeenCalled();
  });
});
