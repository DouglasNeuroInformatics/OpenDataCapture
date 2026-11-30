import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { $InstrumentRepoSyncLog } from '@opendatacapture/schemas/instrument-repo';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { usePluralTranslation } from '@/hooks/usePluralTranslation';
import { getApiErrorMessage } from '@/utils/error';

import { INSTRUMENT_REPOS_QUERY_KEY } from './useInstrumentReposQuery';
import { INSTRUMENT_REPO_SYNC_LOGS_QUERY_KEY } from './useInstrumentRepoSyncLogsQuery';

export function useSyncAllInstrumentReposMutation() {
  const queryClient = useQueryClient();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { t } = useTranslation();
  const tCount = usePluralTranslation();
  return useMutation({
    mutationFn: async () => {
      const response = await axios.post('/v1/instrument-repos/sync/all', undefined, {
        meta: { disableDefaultErrorNotification: true, disableDefaultTimeout: true }
      });
      return $InstrumentRepoSyncLog.array().parse(response.data);
    },
    onError(err) {
      addNotification({
        message: getApiErrorMessage(
          err,
          t({
            en: 'Failed to sync repositories.',
            es: 'Error al sincronizar los repositorios.',
            fr: 'Échec de la synchronisation des dépôts.'
          })
        ),
        type: 'error'
      });
    },
    onMutate() {
      addNotification({
        message: t({
          en: 'Syncing every repository…',
          es: 'Sincronizando todos los repositorios…',
          fr: 'Synchronisation de tous les dépôts…'
        }),
        type: 'info'
      });
    },
    onSettled() {
      void queryClient.invalidateQueries({ queryKey: [INSTRUMENT_REPOS_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: [INSTRUMENT_REPO_SYNC_LOGS_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: ['instrument-info'] });
    },
    onSuccess(logs) {
      const problemCount = logs.filter((log) => log.failures.length > 0 || Boolean(log.message)).length;
      if (problemCount === 0) {
        addNotification({
          message: tCount(logs.length, {
            one: {
              en: '{} repository synced successfully.',
              es: '{} repositorio sincronizado correctamente.',
              fr: '{} dépôt synchronisé avec succès.'
            },
            other: {
              en: '{} repositories synced successfully.',
              es: '{} repositorios sincronizados correctamente.',
              fr: '{} dépôts synchronisés avec succès.'
            }
          }),
          type: 'success'
        });
        return;
      }
      addNotification({
        message: t({
          en: `Repositories with problems: ${problemCount} of ${logs.length}. See the activity log.`,
          es: `Repositorios con problemas: ${problemCount} de ${logs.length}. Consulte el registro de actividad.`,
          fr: `Dépôts avec problèmes : ${problemCount} sur ${logs.length}. Consultez le journal d'activité.`
        }),
        type: 'warning'
      });
    },
    // onError reports the failure; the app default would also hand it to the route error boundary.
    throwOnError: false
  });
}
