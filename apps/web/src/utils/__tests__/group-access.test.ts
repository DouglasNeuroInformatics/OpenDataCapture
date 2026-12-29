import { createMongoAbility } from '@casl/ability';
import type { Ability, RawRuleOf } from '@casl/ability';
import type { TokenGroup } from '@opendatacapture/schemas/auth';
import type { AppAction, AppSubjectName } from '@opendatacapture/schemas/core';
import { describe, expect, it } from 'vitest';

import type { CurrentUser } from '@/store/types';

import {
  canCreateInCurrentGroup,
  canReadCurrentGroup,
  canStartSession,
  GroupAccessDeniedError,
  requireGroupAccess,
  requireRecordAccess,
  requireStartSessionAccess
} from '../group-access';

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

describe('canCreateInCurrentGroup', () => {
  const canCreate = (rules: RawRuleOf<TokenAbility>[], currentGroup: null | TokenGroup = GROUP) => {
    return canCreateInCurrentGroup('Session', { currentGroup, currentUser: userWith(rules) });
  };

  const confinedTo = (...groupIds: string[]): RawRuleOf<TokenAbility>[] => {
    return [{ action: 'create', conditions: { groupId: { in: groupIds } }, subject: 'Session' }];
  };

  it.each([GROUP, null])('should allow a user whose rule is not confined, in a group or in none', (currentGroup) => {
    expect(canCreate([{ action: 'create', subject: 'Session' }], currentGroup)).toBe(true);
    expect(canCreate([{ action: 'manage', subject: 'all' }], currentGroup)).toBe(true);
  });

  it('should allow a user whose rule is confined to groups that include the current one', () => {
    expect(canCreate(confinedTo('group-1', 'group-2'))).toBe(true);
  });

  it('should refuse a user whose rule is confined to another group, which passes a check of the type alone', () => {
    expect(canCreate(confinedTo('group-2'))).toBe(false);
  });

  it('should refuse a user whose rule is confined to a group while none is selected, as the API does', () => {
    expect(canCreate(confinedTo('group-1'), null)).toBe(false);
  });

  it('should allow a user with one rule for the current group beside one for another', () => {
    expect(canCreate([...confinedTo('group-2'), ...confinedTo('group-1')])).toBe(true);
  });

  it('should refuse a user who may only create something else', () => {
    expect(canCreate([{ action: 'create', subject: 'InstrumentRecord' }])).toBe(false);
  });

  it('should refuse a visitor who is not signed in', () => {
    expect(canCreateInCurrentGroup('Session', { currentGroup: null, currentUser: null })).toBe(false);
  });
});

describe('canStartSession', () => {
  const GROUP_WITH_SESSION_INSTRUMENT: TokenGroup = {
    ...GROUP,
    settings: { ...GROUP.settings, sessionInstrumentId: 'form-1' }
  };

  const sessionRules: RawRuleOf<TokenAbility>[] = [
    { action: 'read', subject: 'Group' },
    { action: 'create', subject: 'Session' }
  ];

  const canStart = (currentGroup: null | TokenGroup, rules: RawRuleOf<TokenAbility>[]) => {
    return canStartSession({ currentGroup, currentUser: userWith(rules) });
  };

  it.each([GROUP, null])('should take no permission over records without a session instrument to record', (group) => {
    expect(canStart(group, sessionRules)).toBe(true);
  });

  it('should refuse a user who may not create sessions', () => {
    expect(canStart(GROUP, [{ action: 'read', subject: 'Group' }])).toBe(false);
  });

  it('should refuse a user who cannot read the current group, which the API looks up first', () => {
    expect(canStart(GROUP, [{ action: 'create', subject: 'Session' }])).toBe(false);
  });

  it("should allow a user who may also create the record of the group's session instrument", () => {
    const rules: RawRuleOf<TokenAbility>[] = [...sessionRules, { action: 'create', subject: 'InstrumentRecord' }];
    expect(canStart(GROUP_WITH_SESSION_INSTRUMENT, rules)).toBe(true);
  });

  it('should refuse a user who may create records only in another group than that of the session instrument', () => {
    const conditions = { groupId: { in: ['group-2'] } };
    const rules: RawRuleOf<TokenAbility>[] = [
      ...sessionRules,
      { action: 'create', conditions, subject: 'InstrumentRecord' }
    ];
    expect(canStart(GROUP_WITH_SESSION_INSTRUMENT, rules)).toBe(false);
  });
});

describe('requireStartSessionAccess', () => {
  const open = (rules: RawRuleOf<TokenAbility>[]) => {
    requireStartSessionAccess({ currentGroup: GROUP, currentUser: userWith(rules) });
  };

  it('should let a user who may start a session in the current group open the page', () => {
    expect(() => open([{ action: 'manage', subject: 'all' }])).not.toThrow();
  });

  it('should deny the page to a user who may not, before they fill in what is refused', () => {
    expect(() => open([{ action: 'read', subject: 'Group' }])).toThrow(GroupAccessDeniedError);
  });
});

describe('requireRecordAccess', () => {
  const open = (rules: RawRuleOf<TokenAbility>[]) => {
    requireRecordAccess({ currentGroup: GROUP, currentUser: userWith(rules) });
  };

  it('should let a user who can read the current group and create in it open the page', () => {
    expect(() => {
      open([
        { action: 'read', subject: 'Group' },
        { action: 'create', subject: 'InstrumentRecord' }
      ]);
    }).not.toThrow();
  });

  it('should deny the page to a user who cannot create in the current group, before they fill in what is refused', () => {
    expect(() => open([{ action: 'read', subject: 'Group' }])).toThrow(GroupAccessDeniedError);
  });

  it('should deny the page to a user who cannot read the current group, which the API looks up first', () => {
    expect(() => open([{ action: 'create', subject: 'InstrumentRecord' }])).toThrow(GroupAccessDeniedError);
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
