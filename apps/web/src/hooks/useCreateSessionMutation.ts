import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { $Session } from '@opendatacapture/schemas/session';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import { useMutation } from '@tanstack/react-query';
import axios, { isAxiosError } from 'axios';

export const CREATE_SESSION_MUTATION_KEY = ['create-session'];

export function useCreateSessionMutation() {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  return useMutation({
    mutationFn: async (data: $StartSessionData) => {
      const response = await axios.post('/v1/sessions', data);
      return $Session.parseAsync(response.data);
    },
    mutationKey: CREATE_SESSION_MUTATION_KEY,
    onSuccess() {
      addNotification({ type: 'success' });
    },
    // The error boundary would throw away the details and answers entered, and `services/axios.ts` has already
    // notified the user of a failed request. Nothing else reports a response that does not parse.
    throwOnError: (error) => !isAxiosError(error)
  });
}
