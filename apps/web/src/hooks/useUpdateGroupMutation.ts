import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { $Group } from '@opendatacapture/schemas/group';
import type { $UpdateGroupData } from '@opendatacapture/schemas/group';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { useAppStore } from '@/store';

import { groupQueryOptions } from './useGroupQuery';

type UpdateGroupMutationOptions = {
  /** Whether a success toast is raised. Opt out where the caller renders its own save feedback. */
  successNotification?: boolean;
  /**
   * Whether a rejected update escapes to the router error boundary. Opt out where the caller
   * must stay on the page to recover — a save conflict, for instance.
   */
  throwOnError?: boolean;
};

export function useUpdateGroupMutation({
  successNotification = true,
  throwOnError = true
}: UpdateGroupMutationOptions = {}) {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const currentGroup = useAppStore((store) => store.currentGroup);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: $UpdateGroupData) => {
      // A caller that opts out of throwing is declaring it renders its own failure feedback, so
      // the interceptor's generic error toast would double it; the default path keeps the toast.
      const response = await axios.patch(`/v1/groups/${currentGroup?.id}`, data, {
        meta: { disableDefaultErrorNotification: !throwOnError }
      });
      return $Group.parseAsync(response.data);
    },
    onSuccess(group) {
      // The group the server returns replaces the cached copy, which is read with `staleTime:
      // Infinity` where a refetch would cost an open instrument its page. Without this write a
      // manager who changes a setting here is served the old group until the cache is evicted.
      queryClient.setQueryData(groupQueryOptions(group.id).queryKey, group);
      if (successNotification) {
        addNotification({ type: 'success' });
      }
    },
    throwOnError
  });
}
