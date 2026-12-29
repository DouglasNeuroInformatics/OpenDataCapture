import { useAppStore } from '@/store';
import type { WalkthroughName } from '@/store/types';
import { DEMO_SESSION } from '@/utils/walkthrough';

import { useIsDesktop } from './useIsDesktop';
import { useIsStartingSession } from './useIsStartingSession';

/**
 * The tutorial on screen. The account menu offers none on a small screen or around a session, but a
 * first sign-in makes the welcome tutorial active whatever the user goes on to do. It waits until the
 * screen is large enough and no session but a tutorial's own is being started or in progress.
 */
export function useShownWalkthrough(): null | WalkthroughName {
  const activeWalkthrough = useAppStore((store) => store.activeWalkthrough);
  const hasOwnSession = useAppStore((store) => store.currentSession !== null && store.currentSession !== DEMO_SESSION);
  const isDesktop = useIsDesktop();
  const isStartingSession = useIsStartingSession();
  if (!isDesktop || hasOwnSession || isStartingSession || activeWalkthrough === 'PICKER') {
    return null;
  }
  return activeWalkthrough;
}
