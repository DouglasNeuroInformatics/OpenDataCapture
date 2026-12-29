import { z } from 'zod/v4';

import type { AppStore } from '@/store/types';

/** The condition the API writes on a `Group` rule it confines to some groups. */
const $GroupScope = z.object({ id: z.object({ in: z.array(z.string()) }) });

/** The same for a rule on what is filed under a group. */
const $GroupIdScope = z.object({ groupId: z.object({ in: z.array(z.string()) }) });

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

/**
 * Whether the user may create one of these in the group they are working in. As in the API, a rule
 * confined to some groups covers no other group, nor what is created while none is selected. Matched by
 * hand for the reason above.
 */
function canCreateInCurrentGroup(
  subject: 'InstrumentRecord' | 'Session',
  { currentGroup, currentUser }: GroupAccessState
): boolean {
  return (currentUser?.ability.rulesFor('create', subject) ?? []).some(({ conditions }) => {
    if (!conditions) {
      return true;
    }
    return currentGroup !== null && $GroupIdScope.parse(conditions).groupId.in.includes(currentGroup.id);
  });
}

/**
 * Whether the user may start a session in the group they are working in, or in none while none is
 * selected. A group's session instrument is completed as part of the start and saved as a record, so in
 * a group that has one it also takes permission to create records.
 */
function canStartSession(state: GroupAccessState): boolean {
  const createsRecord = Boolean(state.currentGroup?.settings.sessionInstrumentId);
  return (
    canReadCurrentGroup(state) &&
    canCreateInCurrentGroup('Session', state) &&
    (!createsRecord || canCreateInCurrentGroup('InstrumentRecord', state))
  );
}

function requireGroupAccess(state: GroupAccessState): void {
  if (!canReadCurrentGroup(state)) {
    throw new GroupAccessDeniedError();
  }
}

/** For a page that ends in creating records, so that nobody fills in what the API then refuses. */
function requireRecordAccess(state: GroupAccessState): void {
  requireGroupAccess(state);
  if (!canCreateInCurrentGroup('InstrumentRecord', state)) {
    throw new GroupAccessDeniedError();
  }
}

/** The same for the page that ends in starting a session. */
function requireStartSessionAccess(state: GroupAccessState): void {
  if (!canStartSession(state)) {
    throw new GroupAccessDeniedError();
  }
}

export {
  canCreateInCurrentGroup,
  canReadCurrentGroup,
  canStartSession,
  GroupAccessDeniedError,
  requireGroupAccess,
  requireRecordAccess,
  requireStartSessionAccess
};
