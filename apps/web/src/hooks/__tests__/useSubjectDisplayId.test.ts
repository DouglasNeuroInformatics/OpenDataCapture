import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSubjectDisplayId } from '../useSubjectDisplayId';

const mocks = vi.hoisted(() => ({
  store: { currentGroup: null as null | { settings: { subjectIdDisplayLength?: number } } }
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: typeof mocks.store) => unknown) => selector(mocks.store)
}));

describe('useSubjectDisplayId', () => {
  beforeEach(() => {
    mocks.store.currentGroup = null;
  });

  it('should show the unscoped subject id, so a custom id is not replaced by its group name', () => {
    const { result } = renderHook(() => useSubjectDisplayId('Depression_Clinic$P001'));
    expect(result.current).toBe('P001');
  });

  it('should truncate to the group display length, so hash ids fit on screen', () => {
    mocks.store.currentGroup = { settings: { subjectIdDisplayLength: 4 } };
    const { result } = renderHook(() => useSubjectDisplayId('root$abcdefghijkl'));
    expect(result.current).toBe('abcd');
  });

  it('should fall back to nine characters when the group sets no display length', () => {
    mocks.store.currentGroup = { settings: {} };
    const { result } = renderHook(() => useSubjectDisplayId('root$abcdefghijkl'));
    expect(result.current).toBe('abcdefghi');
  });
});
