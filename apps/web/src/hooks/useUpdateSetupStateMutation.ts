import { useRef } from 'react';

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { $UpdateSetupStateData, SetupState } from '@opendatacapture/schemas/setup';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { SETUP_STATE_QUERY_KEY, setupStateQueryOptions } from './useSetupStateQuery';

const UPDATE_SETUP_STATE_MUTATION_KEY = [SETUP_STATE_QUERY_KEY];

// `branding` waits for the refetch: the login page editor reloads its form when the cached branding
// changes, which has to happen after the save has marked that form clean.
const applySettings = (
  setupState: SetupState | undefined,
  { branding: _branding, ...settings }: $UpdateSetupStateData
) => {
  return setupState && { ...setupState, ...settings };
};

type UpdateSetupStateMutationOptions = {
  /** The notification shown when the update succeeds */
  successNotification?: {
    message: string;
    title: string;
  };
  /**
   * Whether a failure replaces the page with the router error boundary, as the app does by default.
   * Set `false` where the save is autosaved rather than submitted: the user did not ask for the
   * navigation, so the failure belongs beside the control they changed.
   */
  throwOnError?: boolean;
};

// Defaulted here rather than left undefined: `useMutation` spreads these over the query client's
// defaults, so an absent key would read as `false` and silently opt every caller out.
export function useUpdateSetupStateMutation({
  successNotification,
  throwOnError = true
}: UpdateSetupStateMutationOptions = {}) {
  const queryClient = useQueryClient();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  // While saves are in flight, the cache holds changes that may yet fail. This holds only what is stored.
  const storedSetupStateRef = useRef<SetupState>(undefined);

  const { queryKey } = setupStateQueryOptions();
  const isOnlySaveInFlight = () => queryClient.isMutating({ mutationKey: UPDATE_SETUP_STATE_MUTATION_KEY }) === 1;

  return useMutation({
    mutationFn: async (data: $UpdateSetupStateData) => {
      await axios.patch('/v1/setup', data);
    },
    mutationKey: UPDATE_SETUP_STATE_MUTATION_KEY,
    // Cached before the save is sent, so a change made while it is in flight builds on it.
    async onMutate(data) {
      if (isOnlySaveInFlight()) {
        storedSetupStateRef.current = queryClient.getQueryData(queryKey);
      }
      // A refetch already in flight answers with what was stored before this change.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, (setupState) => applySettings(setupState, data));
    },
    // Left to the last save in flight, since either step would drop the changes still queued.
    onSettled() {
      if (isOnlySaveInFlight()) {
        queryClient.setQueryData(queryKey, storedSetupStateRef.current);
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    onSuccess(_, data) {
      storedSetupStateRef.current = applySettings(storedSetupStateRef.current, data);
      if (successNotification) {
        addNotification({
          message: successNotification.message,
          title: successNotification.title,
          type: 'success'
        });
      }
    },
    // The API replaces a setting whole, so saves run one at a time, in the order they were made.
    scope: { id: SETUP_STATE_QUERY_KEY },
    throwOnError
  });
}
