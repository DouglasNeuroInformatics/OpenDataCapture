import { useEffect, useSyncExternalStore } from 'react';

const subscribeToFullscreen = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};

/**
 * Whether a dialog that is asked for can open now. A fullscreen instrument covers every dialog of the page around it,
 * so the page leaves fullscreen first, and the dialog opens, and takes the focus, only once it can be seen.
 */
export const useOpenOutsideFullscreen = (isRequested: boolean) => {
  const isFullscreen = useSyncExternalStore(subscribeToFullscreen, () => Boolean(document.fullscreenElement));

  useEffect(() => {
    if (isRequested && isFullscreen) {
      document.exitFullscreen().catch((error: unknown) => {
        console.error(error);
      });
    }
  }, [isFullscreen, isRequested]);

  return isRequested && !isFullscreen;
};
