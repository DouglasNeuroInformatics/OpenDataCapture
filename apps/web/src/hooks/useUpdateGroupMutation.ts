import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { $Group } from '@opendatacapture/schemas/group';
import type { $UpdateGroupData } from '@opendatacapture/schemas/group';
import { useMutation } from '@tanstack/react-query';
import axios from 'axios';

/**
 * Updates a group, raising a success toast and leaving a rejection to its caller: every
 * caller is a page that must stay put to recover from a refused save — a conflict, for instance — so
 * the update neither reaches the router error boundary nor raises the interceptor's generic error
 * toast, which would double the caller's own message.
 */
export function useUpdateGroupMutation() {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  return useMutation({
    mutationFn: async ({ data, groupId }: { data: $UpdateGroupData; groupId: string }) => {
      const response = await axios.patch(`/v1/groups/${groupId}`, data, {
        meta: { disableDefaultErrorNotification: true }
      });
      return $Group.parseAsync(response.data);
    },
    onSuccess() {
      addNotification({ type: 'success' });
    },
    throwOnError: false
  });
}
