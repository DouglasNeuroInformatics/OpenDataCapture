import { useIsMutating } from '@tanstack/react-query';

import { useAppStore } from '@/store';

import { CREATE_SESSION_MUTATION_KEY } from './useCreateSessionMutation';

/**
 * Whether the user is part-way through starting a session: from the first detail entered until the
 * session is created, which may be after they have left the page that asked for it.
 */
export function useIsStartingSession(): boolean {
  const hasSessionDraft = useAppStore((store) => store.hasSessionDraft);
  const isCreatingSession = useIsMutating({ mutationKey: CREATE_SESSION_MUTATION_KEY }) > 0;
  return hasSessionDraft || isCreatingSession;
}
