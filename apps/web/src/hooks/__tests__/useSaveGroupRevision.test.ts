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
vi.mock('@/hooks/useUpdateGroupMutation', () => ({
  useUpdateGroupMutation: mocks.useUpdateGroupMutation
}));

const GROUP = { id: 'group-1', name: 'Group One', updatedAt: new Date('2026-02-01') } as Group;

const UPDATE = { accessibleInstrumentIds: ['form-1'], expectedUpdatedAt: new Date('2026-01-01') };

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
  const { result } = renderHook(() => useSaveGroupRevision('group-1', { conflictMessage: 'Someone else did' }), {
    wrapper
  });
  return { queryClient, result };
};

describe('useSaveGroupRevision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mutateAsync.mockResolvedValue(GROUP);
    mocks.useUpdateGroupMutation.mockReturnValue({ isPending: false, mutateAsync: mocks.mutateAsync });
  });

  it('should keep a refused save on the page rather than hand it to the router error boundary, and report it itself', () => {
    renderSave();
    expect(mocks.useUpdateGroupMutation).toHaveBeenCalledWith({ throwOnError: false });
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
