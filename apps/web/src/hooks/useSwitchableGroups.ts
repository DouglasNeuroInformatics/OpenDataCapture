import type { TokenGroup } from '@opendatacapture/schemas/auth';
import { useQuery } from '@tanstack/react-query';

import { useAppStore } from '@/store';
import { sortGroupsByName } from '@/utils/group-order';

import { groupsQueryOptions } from './useGroupsQuery';

/**
 * The groups the current user may make their current group. An admin may act in any active group on
 * the platform, not only the ones they belong to, so theirs are fetched; until that resolves they fall
 * back to their own, so the switcher never blanks out while the chrome around it is already on screen.
 * The API already leaves archived groups off everyone's token, but an admin's fetch lists them too.
 * Sorted by name, so the switcher lists them alphabetically.
 */
export function useSwitchableGroups(): TokenGroup[] {
  const currentUser = useAppStore((store) => store.currentUser);
  const isAdmin = currentUser?.ability.can('manage', 'all') ?? false;
  const groupsQuery = useQuery({ ...groupsQueryOptions(), enabled: isAdmin });

  if (!currentUser) {
    return [];
  }
  if (isAdmin && groupsQuery.data) {
    return sortGroupsByName(groupsQuery.data.filter((group) => !group.archivedAt));
  }
  return currentUser.groups;
}
