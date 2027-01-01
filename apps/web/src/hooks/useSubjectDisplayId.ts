import { removeSubjectIdScope } from '@opendatacapture/subject-utils';

import { useAppStore } from '@/store';

/**
 * The subject ID as shown to the reader: unscoped, so a custom ID is not replaced by its group
 * name, and truncated to the group's display length, which shortens hash IDs on screen. Anything
 * that names a file after a subject should use the full unscoped ID instead, so two subjects whose
 * IDs share a prefix do not collide.
 */
export function useSubjectDisplayId(subjectId: string): string {
  const subjectIdDisplayLength = useAppStore((store) => store.currentGroup?.settings.subjectIdDisplayLength);
  return removeSubjectIdScope(subjectId).slice(0, subjectIdDisplayLength ?? 9);
}
