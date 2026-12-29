import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { $Session } from '@opendatacapture/schemas/session';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios, { isAxiosError } from 'axios';

import { isCustomFieldsChangedError } from '@/utils/start-session-refusal';

import { subjectIdentificationSettingsQueryOptions } from './useSubjectIdentificationSettingsQuery';

export const CREATE_SESSION_MUTATION_KEY = ['create-session'];

export function useCreateSessionMutation() {
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  return useMutation({
    mutationFn: async (data: $StartSessionData) => {
      const response = await axios.post('/v1/sessions', data, {
        meta: { disableDefaultErrorNotification: isCustomFieldsChangedError }
      });
      return $Session.parseAsync(response.data);
    },
    mutationKey: CREATE_SESSION_MUTATION_KEY,
    async onError(error) {
      if (!isCustomFieldsChangedError(error)) {
        return;
      }
      addNotification({
        message: t({
          en: 'An administrator changed how subjects are identified after you opened this page, so the session was not started. Identify the subject again.',
          es: 'Un administrador cambió la forma de identificar a los sujetos después de que usted abriera esta página, por lo que la sesión no se inició. Identifique de nuevo al sujeto.',
          fr: "Un administrateur a modifié la façon d'identifier les sujets après l'ouverture de cette page : la session n'a pas été démarrée. Identifiez de nouveau le sujet."
        }),
        title: t({
          en: 'Subject Identification Changed',
          es: 'Identificación de sujetos modificada',
          fr: 'Identification des sujets modifiée'
        }),
        type: 'warning'
      });
      await queryClient.invalidateQueries(subjectIdentificationSettingsQueryOptions());
    },
    onSuccess() {
      addNotification({ type: 'success' });
    },
    // The error boundary would throw away the details and answers entered, and `services/axios.ts` has already
    // notified the user of a failed request. Nothing else reports a response that does not parse.
    throwOnError: (error) => !isAxiosError(error)
  });
}
