import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import type { $CreateSessionData } from '@opendatacapture/schemas/session';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v4';

import { useCreateSessionMutation } from '../useCreateSessionMutation';

const mockAxios = vi.hoisted(() => ({ post: vi.fn() }));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('axios', async (importOriginal) => ({
  ...(await importOriginal<typeof import('axios')>()),
  default: mockAxios
}));

vi.mock('@douglasneuroinformatics/libui/hooks', () => ({
  useNotificationsStore: vi.fn((selector) => selector({ addNotification }))
}));

const DATA: $CreateSessionData = {
  date: new Date('2026-01-01T00:00:00.000Z'),
  groupId: 'group-1',
  subjectData: { id: 'subject-1' },
  type: 'IN_PERSON'
};

const SESSION = {
  createdAt: '2026-01-01T00:00:00.000Z',
  date: '2026-01-01T00:00:00.000Z',
  groupId: 'group-1',
  id: 'session-1',
  subject: null,
  subjectId: 'subject-1',
  type: 'IN_PERSON',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

function renderCreateMutation() {
  // The app's own default, so a rejection that is not kept away from the error boundary throws.
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false, throwOnError: true } } });
  const wrapper = ({ children }: PropsWithChildren) => {
    return createElement(QueryClientProvider, { children, client: queryClient });
  };
  return renderHook(() => useCreateSessionMutation(), { wrapper });
}

describe('useCreateSessionMutation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAxios.post.mockResolvedValue({ data: SESSION });
  });

  it('should send the session as the request body', async () => {
    const { result } = renderCreateMutation();
    await result.current.mutateAsync(DATA);
    expect(mockAxios.post).toHaveBeenCalledWith('/v1/sessions', DATA);
  });

  it('should resolve to the parsed session, so its date is a Date rather than a string', async () => {
    const { result } = renderCreateMutation();
    const session = await result.current.mutateAsync(DATA);
    expect(session.date).toEqual(new Date(SESSION.date));
  });

  it('should reject a malformed session rather than start one the app cannot describe', async () => {
    mockAxios.post.mockResolvedValue({ data: { ...SESSION, type: 'UNKNOWN' } });
    const { result } = renderCreateMutation();
    await expect(result.current.mutateAsync(DATA)).rejects.toThrow(z.ZodError);
    expect(addNotification).not.toHaveBeenCalled();
  });

  it('should keep a failed request out of the router error boundary, so nothing entered for the session is lost', async () => {
    mockAxios.post.mockRejectedValue(new AxiosError('Network Error'));
    const { result } = renderCreateMutation();
    act(() => result.current.mutate(DATA));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('should hand a malformed session to the router error boundary, since no notification reports it', async () => {
    mockAxios.post.mockResolvedValue({ data: { ...SESSION, type: 'UNKNOWN' } });
    const { result } = renderCreateMutation();
    // With no boundary around the hook, what it throws while rendering is rethrown by `act`.
    const render = act(async () => {
      result.current.mutate(DATA);
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    });
    await expect(render).rejects.toThrow(z.ZodError);
  });

  it('should announce success once the session is started', async () => {
    const { result } = renderCreateMutation();
    await result.current.mutateAsync(DATA);
    expect(addNotification).toHaveBeenCalledWith({ type: 'success' });
  });
});
