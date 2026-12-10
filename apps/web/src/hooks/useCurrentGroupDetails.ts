import type { Group } from '@opendatacapture/schemas/group';

import { useAppStore } from '@/store';

import { useGroupQuery } from './useGroupQuery';

/**
 * The whole of the group being worked in, read from the API: the store's copy is the access token's,
 * which leaves out the group's instruments, users and email templates. Null when no group is selected
 * and undefined while the selected one loads, which no caller may read as no group: a page offering
 * the group's instruments would offer every instrument.
 */
export function useCurrentGroupDetails(): Group | null | undefined {
  const currentGroupId = useAppStore((store) => store.currentGroup?.id);
  const groupQuery = useGroupQuery(currentGroupId);
  return currentGroupId ? groupQuery.data : null;
}
