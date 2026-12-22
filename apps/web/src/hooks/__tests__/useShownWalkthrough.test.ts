import type { Session } from '@opendatacapture/schemas/session';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ActiveWalkthrough } from '@/store/types';
import { DEMO_SESSION } from '@/utils/walkthrough';

import { useShownWalkthrough } from '../useShownWalkthrough';

type MockState = {
  activeWalkthrough: ActiveWalkthrough;
  currentSession: null | Session;
  isDesktop: boolean;
  isStartingSession: boolean;
};

const mocks = vi.hoisted((): MockState => ({
  activeWalkthrough: null,
  currentSession: null,
  isDesktop: true,
  isStartingSession: false
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: MockState) => unknown) => selector(mocks)
}));
vi.mock('../useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));
vi.mock('../useIsStartingSession', () => ({ useIsStartingSession: () => mocks.isStartingSession }));

describe('useShownWalkthrough', () => {
  afterEach(cleanup);

  it.each<[string, Partial<MockState>, ActiveWalkthrough]>([
    ['the tutorial that is active', {}, 'WELCOME'],
    ['a tutorial during the example session it started', { currentSession: DEMO_SESSION }, 'WELCOME'],
    ['nothing while a tutorial is only being chosen', { activeWalkthrough: 'PICKER' }, null],
    ['nothing on a small screen, where an active tutorial waits', { isDesktop: false }, null],
    ['nothing while a session is being started', { isStartingSession: true }, null],
    ["nothing during a user's own session", { currentSession: { ...DEMO_SESSION, id: 'session-1' } }, null]
  ])('should return %s', (_, state, expected) => {
    Object.assign(mocks, {
      activeWalkthrough: 'WELCOME',
      currentSession: null,
      isDesktop: true,
      isStartingSession: false,
      ...state
    });
    expect(renderHook(() => useShownWalkthrough()).result.current).toBe(expected);
  });
});
