import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import type { Group } from '@opendatacapture/schemas/group';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSaveGroupRevision } from '../useSaveGroupRevision';

const mocks = vi.hoisted(() => ({
  addNotification: vi.fn(),
  mutateAsync: vi.fn(),
  refreshGroup: vi.fn(),
  useUpdateGroupMutation: vi.fn()
}));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: (selector: (store: { addNotification: typeof mocks.addNotification }) => unknown) => {
    return selector({ addNotification: mocks.addNotification });
  },
  useTranslation: () => ({
    t: (value: string | { en: string }) => (typeof value === 'string' ? value : value.en)
  })
}));
vi.mock('@/store', () => ({
  useAppStore: (selector: (store: { refreshGroup: typeof mocks.refreshGroup }) => unknown) => {
    return selector({ refreshGroup: mocks.refreshGroup });
  }
}));
vi.mock('@/hooks/useUpdateGroupMutation', () => ({
  useUpdateGroupMutation: mocks.useUpdateGroupMutation
}));

const GROUP = { id: 'group-1', name: 'Group One', updatedAt: new Date('2026-02-01') } as Group;

const UPDATE = {
  data: { accessibleInstrumentIds: ['form-1'], expectedUpdatedAt: new Date('2026-01-01') },
  groupId: 'group-1'
};

const rejectWithStatus = (status: number) => {
  mocks.mutateAsync.mockRejectedValueOnce(
    new AxiosError('Refused', undefined, undefined, undefined, {
      config: { headers: new AxiosHeaders() },
      data: {},
      headers: {},
      status,
      statusText: 'Refused'
    })
  );
};

const renderSave = () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  const { result } = renderHook(() => useSaveGroupRevision({ conflictMessage: 'Someone else did' }), { wrapper });
  return { queryClient, result };
};

describe('useSaveGroupRevision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mutateAsync.mockResolvedValue(GROUP);
    mocks.useUpdateGroupMutation.mockReturnValue({ isPending: false, mutateAsync: mocks.mutateAsync });
  });

  it('should report a save that went through, and send the update as it was given', async () => {
    const { result } = renderSave();
    await expect(result.current.save(UPDATE)).resolves.toEqual({ outcome: 'saved' });
    expect(mocks.mutateAsync).toHaveBeenCalledWith(UPDATE);
  });

  it('should seed the group query from the response rather than invalidating, which would leave the next edit on the older revision', async () => {
    const { queryClient, result } = renderSave();
    const setQueryData = vi.spyOn(queryClient, 'setQueryData');
    await result.current.save(UPDATE);
    expect(setQueryData).toHaveBeenCalledWith(['group', 'group-1'], GROUP);
  });

  it('should put the saved group in the store, whose copy the group switcher restores and the session pages read', async () => {
    const { result } = renderSave();
    await result.current.save(UPDATE);
    expect(mocks.refreshGroup).toHaveBeenCalledWith(GROUP);
  });

  it("should replace the group in the groups query, so an administrator's switcher offers the saved copy", async () => {
    const { queryClient, result } = renderSave();
    const other = { id: 'group-2' } as Group;
    queryClient.setQueryData(['groups'], [{ ...GROUP, name: 'Before' }, other]);
    await result.current.save(UPDATE);
    expect(queryClient.getQueryData(['groups'])).toEqual([GROUP, other]);
  });

  it('should not refetch the groups, since a refetch that failed would replace the page and any edit still on it', async () => {
    const { queryClient, result } = renderSave();
    queryClient.setQueryData(['groups'], [GROUP]);
    await result.current.save(UPDATE);
    expect(queryClient.getQueryState(['groups'])?.isInvalidated).toBe(false);
  });

  it('should leave the groups query empty when nothing has read it, as for anyone but an administrator', async () => {
    const { queryClient, result } = renderSave();
    await result.current.save(UPDATE);
    expect(queryClient.getQueryData(['groups'])).toBeUndefined();
  });

  it('should leave announcing a save that went through to the mutation, which raises that toast itself', async () => {
    const { result } = renderSave();
    await result.current.save(UPDATE);
    expect(mocks.addNotification).not.toHaveBeenCalled();
  });

  it("should report a group that moved on as a conflict, in the caller's own words", async () => {
    rejectWithStatus(409);
    const { result } = renderSave();
    await expect(result.current.save(UPDATE)).resolves.toEqual({ outcome: 'conflict' });
    expect(mocks.addNotification).toHaveBeenCalledWith({
      message: 'Someone else did',
      title: 'Save Failed',
      type: 'error'
    });
  });

  it('should read back the group a conflict named before reporting it, so the next save is composed against that revision', async () => {
    rejectWithStatus(409);
    const { queryClient, result } = renderSave();
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
    await result.current.save(UPDATE);
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['group', 'group-1'] });
  });

  it('should leave the group query alone after a refusal that was not a conflict, as nothing says the group changed', async () => {
    rejectWithStatus(500);
    const { queryClient, result } = renderSave();
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
    await result.current.save(UPDATE);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it('should report any other refusal as a save that did not go through', async () => {
    rejectWithStatus(500);
    const { result } = renderSave();
    await expect(result.current.save(UPDATE)).resolves.toEqual({ outcome: 'failed' });
    expect(mocks.addNotification).toHaveBeenCalledWith({
      message: 'Your changes were not saved. Check your connection and try again.',
      title: 'Save Failed',
      type: 'error'
    });
  });

  it('should report a failure that carries no response the same way, as nothing says the group changed', async () => {
    mocks.mutateAsync.mockRejectedValueOnce(new Error('Network Error'));
    const { result } = renderSave();
    await expect(result.current.save(UPDATE)).resolves.toEqual({ outcome: 'failed' });
  });

  it('should report a save in flight, so the caller can disable the control that started it', () => {
    mocks.useUpdateGroupMutation.mockReturnValue({ isPending: true, mutateAsync: mocks.mutateAsync });
    const { result } = renderSave();
    expect(result.current.isSaving).toBe(true);
  });
});
