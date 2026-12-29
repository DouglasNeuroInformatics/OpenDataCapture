import type { PropsWithChildren } from 'react';
import { createElement } from 'react';

import type { $CreateSessionData } from '@opendatacapture/schemas/session';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useCreateSessionMutation } from '../useCreateSessionMutation';
import { useIsStartingSession } from '../useIsStartingSession';

import '@/services/i18n';

const mocks = vi.hoisted(() => ({ post: vi.fn(), store: { hasSessionDraft: false } }));

vi.mock('axios', () => ({ default: { post: mocks.post } }));
vi.mock('@/store', () => ({
  useAppStore: (selector: (store: typeof mocks.store) => unknown) => selector(mocks.store)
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

const createWrapper = () => {
  const queryClient = new QueryClient();
  return ({ children }: PropsWithChildren) => createElement(QueryClientProvider, { children, client: queryClient });
};

describe('useIsStartingSession', () => {
  afterEach(() => {
    cleanup();
    mocks.store.hasSessionDraft = false;
  });

  it('should be false while no details have been entered and none are being submitted', () => {
    expect(renderHook(() => useIsStartingSession(), { wrapper: createWrapper() }).result.current).toBe(false);
  });

  it('should be true once details have been entered', () => {
    mocks.store.hasSessionDraft = true;
    expect(renderHook(() => useIsStartingSession(), { wrapper: createWrapper() }).result.current).toBe(true);
  });

  it('should be true until the session is created, even after the page that asked for it is gone', async () => {
    const response = Promise.withResolvers<{ data: typeof SESSION }>();
    mocks.post.mockReturnValueOnce(response.promise);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useIsStartingSession(), { wrapper });
    const page = renderHook(() => useCreateSessionMutation(), { wrapper });
    const creation = page.result.current.mutateAsync(DATA);
    page.unmount();
    await waitFor(() => expect(result.current).toBe(true));
    await act(async () => {
      response.resolve({ data: SESSION });
      await creation;
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
