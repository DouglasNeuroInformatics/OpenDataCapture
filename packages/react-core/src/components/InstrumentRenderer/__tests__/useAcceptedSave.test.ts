import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAcceptedSave } from '../useAcceptedSave';

const { promise: pendingSave } = Promise.withResolvers<void>();

function renderAcceptedSave() {
  return renderHook(({ itemKey }) => useAcceptedSave(itemKey), { initialProps: { itemKey: 0 } });
}

describe('useAcceptedSave', () => {
  it('should return the pending save, so a repeat submission waits on it rather than resolving at once', () => {
    const { result } = renderAcceptedSave();
    void result.current.acceptSave(pendingSave);
    expect(result.current.getAcceptedSave()).toBe(pendingSave);
  });

  it('should forget a save that fails, so the item can be submitted again', async () => {
    const { result } = renderAcceptedSave();
    const save = result.current.acceptSave(Promise.reject(new Error('Network Error')));
    await expect(save).rejects.toThrow('Network Error');
    expect(result.current.getAcceptedSave()).toBeUndefined();
  });

  it('should keep a save that succeeds, so a late submission of a saved item does not save it again', async () => {
    const { result } = renderAcceptedSave();
    await result.current.acceptSave(undefined);
    expect(result.current.getAcceptedSave()).toBeInstanceOf(Promise);
  });

  it('should hold no save for the next item, so a series is not blocked after its first item', () => {
    const { rerender, result } = renderAcceptedSave();
    void result.current.acceptSave(pendingSave);
    rerender({ itemKey: 1 });
    expect(result.current.getAcceptedSave()).toBeUndefined();
  });
});
