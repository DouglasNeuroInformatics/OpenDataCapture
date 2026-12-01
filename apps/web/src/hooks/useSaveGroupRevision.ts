import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { $UpdateGroupData } from '@opendatacapture/schemas/group';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import { groupQueryOptions } from '@/hooks/useGroupQuery';
import { useUpdateGroupMutation } from '@/hooks/useUpdateGroupMutation';

/** `conflict` is a group that moved on since the edit was composed against it. */
type SaveGroupRevisionResult = { outcome: 'conflict' | 'failed' | 'saved' };

/**
 * An update that replaces a stored list, which the server refuses unless it names the revision it was
 * composed against. Required here rather than left to each call site to remember.
 */
type RevisionPinnedUpdate = $UpdateGroupData & { expectedUpdatedAt: Date };

/**
 * Saves a group whose update replaces one of its stored lists wholesale, with the notification each
 * outcome needs. A revision newer than the one the update was composed from would pass the server's
 * check while replacing the list from an edit composed before whatever it overwrites, so what the
 * caller pins has to be the revision it read.
 *
 * The saved group is written straight into the group query rather than invalidated, because every
 * write moves `updatedAt` and the next edit has to be composed against the revision this one made.
 * What a conflict calls for is the caller's: a page whose editable state is derived from the query
 * refetches, while one holding an edit the user has not saved cannot, or the refetch would arm that
 * same edit with a revision it was never composed against.
 */
export function useSaveGroupRevision(groupId: string | undefined, { conflictMessage }: { conflictMessage: string }) {
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const queryClient = useQueryClient();
  // A conflict has to be recoverable in place, so it must not reach the router error boundary; opting
  // out is also what suppresses the interceptor's generic toast, which would double the message below.
  const updateGroupMutation = useUpdateGroupMutation({ throwOnError: false });

  const save = async (update: RevisionPinnedUpdate): Promise<SaveGroupRevisionResult> => {
    try {
      const group = await updateGroupMutation.mutateAsync(update);
      queryClient.setQueryData(groupQueryOptions(groupId).queryKey, group);
      return { outcome: 'saved' };
    } catch (err) {
      const isConflict = isAxiosError(err) && err.response?.status === 409;
      addNotification({
        message: isConflict
          ? conflictMessage
          : t({
              en: 'Your changes were not saved. Check your connection and try again.',
              es: 'Sus cambios no se guardaron. Compruebe su conexión e inténtelo de nuevo.',
              fr: "Vos modifications n'ont pas été enregistrées. Vérifiez votre connexion et réessayez."
            }),
        title: t({ en: 'Save Failed', es: 'Error al guardar', fr: "Échec de l'enregistrement" }),
        type: 'error'
      });
      return { outcome: isConflict ? 'conflict' : 'failed' };
    }
  };

  return { isSaving: updateGroupMutation.isPending, save };
}

export type { RevisionPinnedUpdate, SaveGroupRevisionResult };
