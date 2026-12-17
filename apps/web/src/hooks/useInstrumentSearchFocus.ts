import { useEffect } from 'react';

import { useAppStore } from '@/store';

/**
 * Focuses the instrument search bar as a showcase page mounts, so the user can type straight away.
 * Not while a tutorial is running: its card owns the keyboard, and a step that has just focused its
 * forward action would otherwise lose focus to the page it has navigated to, leaving the card's
 * controls unreachable until the user clicks one.
 */
export function useInstrumentSearchFocus(): void {
  const activeWalkthrough = useAppStore((store) => store.activeWalkthrough);

  useEffect(() => {
    if (activeWalkthrough) {
      return;
    }
    document.querySelector<HTMLInputElement>('[data-testid="instrument-search-bar"] input')?.focus();
  }, [activeWalkthrough]);
}
