import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useOpenOutsideFullscreen } from '../useOpenOutsideFullscreen';

const exitFullscreen = vi.fn(() => Promise.resolve());

/** happy-dom implements no Fullscreen API, so it is installed here with `element` as the fullscreen element. */
const changeFullscreen = (element: Element | null) => {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: element });
  act(() => {
    document.dispatchEvent(new Event('fullscreenchange'));
  });
};

describe('useOpenOutsideFullscreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(document, 'exitFullscreen');
    Reflect.deleteProperty(document, 'fullscreenElement');
    vi.restoreAllMocks();
  });

  it('should open at once when nothing is fullscreen', () => {
    const { result } = renderHook(() => useOpenOutsideFullscreen(true));
    expect(result.current).toBe(true);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it('should leave fullscreen first, and open only once it has, since a dialog under it cannot be seen', () => {
    changeFullscreen(document.createElement('iframe'));
    const { result } = renderHook(() => useOpenOutsideFullscreen(true));
    expect(result.current).toBe(false);
    expect(exitFullscreen).toHaveBeenCalledOnce();
    changeFullscreen(null);
    expect(result.current).toBe(true);
  });

  it('should leave a fullscreen that was still being entered when the dialog opened', () => {
    const { result } = renderHook(() => useOpenOutsideFullscreen(true));
    changeFullscreen(document.createElement('iframe'));
    expect(result.current).toBe(false);
    expect(exitFullscreen).toHaveBeenCalledOnce();
  });

  it('should leave fullscreen alone while no dialog is asked for', () => {
    changeFullscreen(document.createElement('iframe'));
    const { result } = renderHook(() => useOpenOutsideFullscreen(false));
    expect(result.current).toBe(false);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it('should log an error when the browser refuses to leave fullscreen', async () => {
    const error = new TypeError('Not in fullscreen');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    exitFullscreen.mockRejectedValueOnce(error);
    changeFullscreen(document.createElement('iframe'));
    renderHook(() => useOpenOutsideFullscreen(true));
    await vi.waitFor(() => expect(errorSpy).toHaveBeenCalledExactlyOnceWith(error));
  });
});
