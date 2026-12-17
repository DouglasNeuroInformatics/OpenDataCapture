import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInstrumentSearchFocus } from '../useInstrumentSearchFocus';

const mocks = vi.hoisted(() => ({ activeWalkthrough: null as null | string }));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: { activeWalkthrough: null | string }) => unknown) => {
    return selector({ activeWalkthrough: mocks.activeWalkthrough });
  }
}));

const addSearchBar = () => {
  const container = document.createElement('div');
  container.setAttribute('data-testid', 'instrument-search-bar');
  const input = document.createElement('input');
  container.append(input);
  document.body.append(container);
  return input;
};

describe('useInstrumentSearchFocus', () => {
  beforeEach(() => {
    mocks.activeWalkthrough = null;
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
  });

  it('should focus the search bar on arrival, so the user can type a title straight away', () => {
    const input = addSearchBar();
    renderHook(() => useInstrumentSearchFocus());
    expect(document.activeElement).toBe(input);
  });

  it('should leave focus with the tutorial card while a tutorial runs, whose controls answer the keyboard', () => {
    mocks.activeWalkthrough = 'REMOTE_ASSIGNMENT';
    const input = addSearchBar();
    renderHook(() => useInstrumentSearchFocus());
    expect(document.activeElement).not.toBe(input);
  });

  it('should do nothing on a page with no search bar, rather than throw where one is still rendering', () => {
    renderHook(() => useInstrumentSearchFocus());
    expect(document.activeElement).toBe(document.body);
  });
});
