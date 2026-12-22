import { useAppStore } from '@/store';
import type { WalkthroughName } from '@/store/types';

import { useIsDesktop } from './useIsDesktop';

/**
 * The tutorial on screen. A small screen shows none, although a first sign-in there still makes the
 * welcome tutorial the active one.
 */
export function useShownWalkthrough(): null | WalkthroughName {
  const activeWalkthrough = useAppStore((store) => store.activeWalkthrough);
  const isDesktop = useIsDesktop();
  return isDesktop && activeWalkthrough !== 'PICKER' ? activeWalkthrough : null;
}
