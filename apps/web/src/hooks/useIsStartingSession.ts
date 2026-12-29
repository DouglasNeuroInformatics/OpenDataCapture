import { useAppStore } from '@/store';

import { useIsCreatingSession } from './useIsCreatingSession';

/**
 * Whether the user is part-way through starting a session: from the first detail entered until the
 * session is created, which may be after they have left the page that asked for it.
 */
export function useIsStartingSession(): boolean {
  const hasSessionDraft = useAppStore((store) => store.hasSessionDraft);
  const isCreatingSession = useIsCreatingSession();
  return hasSessionDraft || isCreatingSession;
}
