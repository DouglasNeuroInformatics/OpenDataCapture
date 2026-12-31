import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import type { $InitAppOptions } from '@opendatacapture/schemas/setup';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { getSetupTokenRefusalCode } from '@/utils/setup-token-refusal';

import { SETUP_STATE_QUERY_KEY } from './useSetupStateQuery';

const isSetupTokenRefusal = (error: unknown) => getSetupTokenRefusalCode(error) !== null;

export function useCreateSetupStateMutation() {
  const queryClient = useQueryClient();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  return useMutation({
    mutationFn: (data: $InitAppOptions) => {
      return axios.post('/v1/setup', data, {
        meta: {
          disableDefaultErrorNotification: isSetupTokenRefusal,
          disableDefaultTimeout: true
        }
      });
    },
    onSuccess: async () => {
      addNotification({ type: 'success' });
      await queryClient.invalidateQueries({ queryKey: [SETUP_STATE_QUERY_KEY] });
    },
    // The setup page reports a refused token on the form, which keeps what was entered.
    throwOnError: (error) => !isSetupTokenRefusal(error)
  });
}
