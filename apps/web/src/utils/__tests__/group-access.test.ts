import { createMongoAbility } from '@casl/ability';
import type { Ability, RawRuleOf } from '@casl/ability';
import type { TokenGroup } from '@opendatacapture/schemas/auth';
import type { AppAction, AppSubjectName } from '@opendatacapture/schemas/core';
import { describe, expect, it } from 'vitest';

import type { CurrentUser } from '@/store/types';

import { canReadCurrentGroup, GroupAccessDeniedError, requireGroupAccess } from '../group-access';

type TokenAbility = Ability<[AppAction, AppSubjectName], any>;

const GROUP: TokenGroup = {
  id: 'group-1',
  name: 'Group One',
  settings: { defaultIdentificationMethod: 'CUSTOM_ID' },
  type: 'CLINICAL'
};

/** A user holding these rules, as the access token signs them: conditions written for Prisma. */
const userWith = (rules: RawRuleOf<TokenAbility>[]): CurrentUser => ({
  ability: createMongoAbility<TokenAbility>(rules),
  firstName: null,
  groups: [GROUP],
  id: 'user-1',
  lastName: null,
  mustResetPassword: false,
  username: 'jdoe'
});

const canRead = (rules: RawRuleOf<TokenAbility>[]) => {
  return canReadCurrentGroup({ currentGroup: GROUP, currentUser: userWith(rules) });
};

describe('canReadCurrentGroup', () => {
  it('should allow a user who can read every group', () => {
    expect(canRead([{ action: 'read', subject: 'Group' }])).toBe(true);
  });

  it('should allow a user whose rule is confined to groups that include the current one', () => {
    expect(canRead([{ action: 'manage', conditions: { id: { in: ['group-1', 'group-2'] } }, subject: 'Group' }])).toBe(
      true
    );
  });

  it('should refuse a user whose rule is confined to another group, which the API would answer with 404', () => {
    expect(canRead([{ action: 'read', conditions: { id: { in: ['group-2'] } }, subject: 'Group' }])).toBe(false);
  });

  it('should refuse a user with no rule on groups', () => {
    expect(canRead([{ action: 'read', subject: 'Subject' }])).toBe(false);
  });

  it('should allow a user who cannot read groups while none is selected, since the page then reads none', () => {
    expect(canReadCurrentGroup({ currentGroup: null, currentUser: userWith([]) })).toBe(true);
  });

  it('should refuse a visitor who is not signed in while a group is selected', () => {
    expect(canReadCurrentGroup({ currentGroup: GROUP, currentUser: null })).toBe(false);
  });
});

describe('requireGroupAccess', () => {
  it('should let a user who can read the current group open the page', () => {
    expect(() => {
      requireGroupAccess({ currentGroup: GROUP, currentUser: userWith([{ action: 'manage', subject: 'all' }]) });
    }).not.toThrow();
  });

  it('should deny the page to a user who cannot read the current group, so the error component shows why', () => {
    expect(() => requireGroupAccess({ currentGroup: GROUP, currentUser: userWith([]) })).toThrow(
      GroupAccessDeniedError
    );
  });
});
