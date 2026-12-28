import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { $DeleteBulkAssignmentsResult } from '@opendatacapture/schemas/assignment';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';

import { ASSIGNMENTS_QUERY_KEY_PREFIX } from '@/hooks/useAssignmentsQuery';
import { usePluralTranslation } from '@/hooks/usePluralTranslation';

export function useDeleteBulkAssignmentsMutation() {
  const queryClient = useQueryClient();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const tCount = usePluralTranslation();
  return useMutation({
    mutationFn: async ({ ids }: { ids: string[] }) => {
      const response = await axios.post('/v1/assignments/bulk/delete', { ids });
      return $DeleteBulkAssignmentsResult.parse(response.data);
    },
    onSuccess({ deletedCount }, { ids }) {
      void queryClient.invalidateQueries({ queryKey: [ASSIGNMENTS_QUERY_KEY_PREFIX] });
      if (deletedCount === ids.length) {
        addNotification({ type: 'success' });
        return;
      }
      // Counted rather than read from `failedIds`, which leaves out an assignment the server skipped
      // because it was completed, canceled or deleted, or expired with answers, after the list loaded.
      addNotification({
        message: tCount(ids.length - deletedCount, {
          one: {
            en: '{} assignment could not be deleted.',
            es: 'No se pudo eliminar {} tarea.',
            fr: "{} tâche n'a pas pu être supprimée."
          },
          other: {
            en: '{} assignments could not be deleted.',
            es: 'No se pudieron eliminar {} tareas.',
            fr: "{} tâches n'ont pas pu être supprimées."
          }
        }),
        type: 'error'
      });
    }
  });
}
