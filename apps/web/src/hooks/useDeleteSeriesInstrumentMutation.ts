import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { GROUP_QUERY_KEY_PREFIX } from '@/hooks/useGroupQuery';
import { getApiErrorMessage } from '@/utils/error';

/**
 * Delete a series instrument. Only series may be deleted through this endpoint — the API refuses any
 * scalar instrument, and refuses a series that already has records or assignments — so a rejection here
 * is an expected outcome the user must be told about, not an exceptional one.
 *
 * Failures are reported by the `onError` notification below. Callers that need to react to the outcome
 * should pass per-call callbacks to `mutate` rather than awaiting `mutateAsync`:
 *
 * ```ts
 * mutate({ id }, { onSettled: closeDialog, onSuccess: () => forget(id) });
 * ```
 */
export function useDeleteSeriesInstrumentMutation() {
  const queryClient = useQueryClient();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const { t } = useTranslation();
  return useMutation({
    mutationFn: ({ id }: { id: string }) => {
      return axios.delete(`/v1/instruments/${id}`, { meta: { disableDefaultErrorNotification: true } });
    },
    onError(err) {
      addNotification({
        message: getApiErrorMessage(
          err,
          t({
            en: 'Failed to delete instrument.',
            es: 'Error al eliminar el instrumento.',
            fr: "Échec de la suppression de l'instrument."
          })
        ),
        type: 'error'
      });
    },
    async onSuccess() {
      addNotification({ type: 'success' });
      void queryClient.invalidateQueries({ queryKey: ['instrument-info'] });
      // A series id is a hash of its title, items and owning group, so recreating a deleted series with
      // the same title and items yields the same id — and the bundle cached under it, which is never
      // revalidated, would otherwise render the old series.
      queryClient.removeQueries({ queryKey: ['instrument-bundle'] });
      // The server has already detached the instrument from every group, which moves each one's
      // revision, and does not report which groups listed it, so they are all refetched. The delete
      // settles only once they are back: a save composed before then would name the revision this
      // delete replaced and be refused as though another manager had changed the group.
      await queryClient.invalidateQueries({ queryKey: [GROUP_QUERY_KEY_PREFIX] });
    },
    // The app default is throwOnError: true, which would rethrow the error during render and hand a
    // routine "this series still has records" refusal to the route error boundary.
    throwOnError: false
  });
}
