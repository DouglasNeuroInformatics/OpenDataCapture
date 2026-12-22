import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ActiveWalkthrough } from '@/store/types';

import { useShownWalkthrough } from '../useShownWalkthrough';

type MockState = { activeWalkthrough: ActiveWalkthrough; isDesktop: boolean };

const mocks = vi.hoisted((): MockState => ({ activeWalkthrough: null, isDesktop: true }));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: Pick<MockState, 'activeWalkthrough'>) => unknown) => selector(mocks)
}));
vi.mock('../useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));

describe('useShownWalkthrough', () => {
  afterEach(cleanup);

  it.each<[string, MockState, ActiveWalkthrough]>([
    ['the tutorial that is active', { activeWalkthrough: 'WELCOME', isDesktop: true }, 'WELCOME'],
    ['nothing while a tutorial is only being chosen', { activeWalkthrough: 'PICKER', isDesktop: true }, null],
    [
      'nothing on a small screen, where an active tutorial is not shown',
      { activeWalkthrough: 'WELCOME', isDesktop: false },
      null
    ]
  ])('should return %s', (_, state, expected) => {
    Object.assign(mocks, state);
    expect(renderHook(() => useShownWalkthrough()).result.current).toBe(expected);
  });
});
