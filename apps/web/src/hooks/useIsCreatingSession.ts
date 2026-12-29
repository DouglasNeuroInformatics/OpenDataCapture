import { useIsMutating } from '@tanstack/react-query';

import { CREATE_SESSION_MUTATION_KEY } from './useCreateSessionMutation';

/** Whether a session is being created, wherever in the app it was asked for. */
export function useIsCreatingSession(): boolean {
  return useIsMutating({ mutationKey: CREATE_SESSION_MUTATION_KEY }) > 0;
}
