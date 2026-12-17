import { z } from 'zod/v4';

import type { AppStore } from '@/store/types';

/** The condition the API writes on a `Group` rule it confines to some groups. */
const $GroupScope = z.object({ id: z.object({ in: z.array(z.string()) }) });

type GroupAccessState = Pick<AppStore, 'currentGroup' | 'currentUser'>;

/**
 * Thrown from the `beforeLoad` of a page the user may not open for the group they are working in.
 * The router's error component renders it as an Access Denied notice inside the layout, so the
 * navigation to the pages they may open stays on screen.
 */
class GroupAccessDeniedError extends Error {
  override name = 'GroupAccessDeniedError';
}

/**
 * Whether the user may open a page that reads the current group from the API, which refuses a user
 * whose rules do not cover that group. Every base permission level's rules cover each group the token
 * carries, so only an account without one is kept out, and only while a group is selected: with
 * none, such a page reads no group. The rules are matched by hand because their conditions are
 * written for Prisma, which the client's ability cannot evaluate; the API writes no `cannot` rule,
 * so any rule covering the group grants it.
 */
function canReadCurrentGroup({ currentGroup, currentUser }: GroupAccessState): boolean {
  if (currentGroup === null) {
    return true;
  }
  return (currentUser?.ability.rulesFor('read', 'Group') ?? []).some(({ conditions }) => {
    return !conditions || $GroupScope.parse(conditions).id.in.includes(currentGroup.id);
  });
}

function requireGroupAccess(state: GroupAccessState): void {
  if (!canReadCurrentGroup(state)) {
    throw new GroupAccessDeniedError();
  }
}

export { canReadCurrentGroup, GroupAccessDeniedError, requireGroupAccess };
