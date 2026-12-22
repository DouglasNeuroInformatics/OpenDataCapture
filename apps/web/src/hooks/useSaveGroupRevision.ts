import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { $UpdateGroupData } from '@opendatacapture/schemas/group';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

import { groupQueryOptions } from '@/hooks/useGroupQuery';
import { GROUPS_QUERY_KEY, groupsQueryOptions } from '@/hooks/useGroupsQuery';
import { useUpdateGroupMutation } from '@/hooks/useUpdateGroupMutation';
import { useAppStore } from '@/store';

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
 * A conflict refetches the group, and settles only once it is back, so the next edit is composed
 * against the revision that refused this one. An edit a caller keeps across a conflict has to be
 * kept as a difference to apply over that revision, never as a list composed against the older one,
 * which the refetch would arm with a revision it was never composed against.
 */
export function useSaveGroupRevision({ conflictMessage }: { conflictMessage: string }) {
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const refreshGroup = useAppStore((store) => store.refreshGroup);
  const queryClient = useQueryClient();
  const updateGroupMutation = useUpdateGroupMutation();

  const save = async ({
    data,
    groupId
  }: {
    data: RevisionPinnedUpdate;
    groupId: string;
  }): Promise<SaveGroupRevisionResult> => {
    try {
      const group = await updateGroupMutation.mutateAsync({ data, groupId });
      // A read already on its way may carry the group as it was before the save, so it is dropped rather
      // than left to replace what the save returned.
      const { queryKey } = groupQueryOptions(group.id);
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, group);
      // The group switcher hands out its own copies: an administrator's from the groups query, everyone
      // else's from the store. Left as they were, switching away and back would restore the old settings.
      refreshGroup(group);
      const replaceInGroups = () => {
        queryClient.setQueryData(groupsQueryOptions().queryKey, (groups) => {
          return groups?.map((other) => (other.id === group.id ? group : other));
        });
      };
      // Not refetched, since the save changed no other group and a refetch that failed would replace the
      // page, and any edit still on it, with an error.
      replaceInGroups();
      // A read of the list already on its way is left to finish, since it may be the first one or bring a
      // change to another group, and the saved group is put back in what it returns.
      const groupsRead = queryClient.getQueryCache().find({ queryKey: [GROUPS_QUERY_KEY] })?.promise;
      void groupsRead?.then(replaceInGroups, () => undefined);
      return { outcome: 'saved' };
    } catch (err) {
      const isConflict = isAxiosError(err) && err.response?.status === 409;
      if (isConflict) {
        await queryClient.invalidateQueries({ queryKey: groupQueryOptions(groupId).queryKey });
      }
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
