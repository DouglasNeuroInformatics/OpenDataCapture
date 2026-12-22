import { subject } from '@casl/ability';
import { LoggingService } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { $AppAction, $AppSubjectName } from '@opendatacapture/schemas/core';
import type { GroupScopableSubjectName } from '@opendatacapture/schemas/core';
import { beforeEach, describe, expect, it } from 'vitest';

import { AbilityFactory } from '../ability.factory.js';
import { accessibleQuery } from '../ability.utils.js';

import type { AppAbility } from '../auth.types.js';

/**
 * A row inside and a row outside `group-1`, per model a grant may be confined to. Typed over the
 * schema's list so that making a subject scopable without a case here fails to compile.
 */
const GROUP_SCOPED_ROWS: { [K in GroupScopableSubjectName]: { inGroup: object; outOfGroup: object } } = {
  Assignment: { inGroup: { groupId: 'group-1' }, outOfGroup: { groupId: 'group-2' } },
  Group: { inGroup: { id: 'group-1' }, outOfGroup: { id: 'group-2' } },
  InstrumentRecord: { inGroup: { groupId: 'group-1' }, outOfGroup: { groupId: 'group-2' } },
  InstrumentRepo: { inGroup: { groupIds: ['group-1'] }, outOfGroup: { groupIds: ['group-2'] } },
  Session: { inGroup: { groupId: 'group-1' }, outOfGroup: { groupId: 'group-2' } },
  Subject: { inGroup: { groupIds: ['group-1'] }, outOfGroup: { groupIds: ['group-2'] } },
  User: { inGroup: { groupIds: ['group-1'] }, outOfGroup: { groupIds: ['group-2'] } }
};

describe('AbilityFactory', () => {
  let abilityFactory: AbilityFactory;
  let loggingService: MockedInstance<LoggingService>;

  beforeEach(() => {
    loggingService = MockFactory.createMock(LoggingService);
    abilityFactory = new AbilityFactory(loggingService as unknown as LoggingService);
  });

  it('should allow admin to manage all', () => {
    const payload = {
      additionalPermissions: undefined,
      basePermissionLevel: 'ADMIN',
      firstName: 'Test',
      groups: [{ id: 'group-1' }],
      id: 'user-1',
      lastName: 'User',
      permissions: [] as any,
      username: 'admin-user'
    };

    const ability = abilityFactory.createForPayload(payload as any, []);

    expect(ability.can('manage', 'all')).toBe(true);
  });

  it('should reduce a user owing a password reset to reading themselves, whatever their permission level', () => {
    const ability = abilityFactory.createForPayload(
      {
        additionalPermissions: [{ action: 'read', groupId: null, subject: 'Subject' }],
        basePermissionLevel: 'ADMIN',
        firstName: 'Test',
        groups: [{ id: 'group-1' }],
        id: 'user-1',
        lastName: 'User',
        mustResetPassword: true,
        username: 'admin-user'
      } as any,
      []
    );

    // Allowed, because `updateSelfById` is gated on it and is the only way out of the reset.
    expect(ability.can('read', subject('User', { id: 'user-1' }) as any)).toBe(true);

    // Everything else is refused, including the level's own grants and any additional permissions.
    expect(ability.can('manage', 'all')).toBe(false);
    expect(ability.can('read', subject('User', { id: 'user-2' }) as any)).toBe(false);
    expect(ability.can('update', subject('User', { id: 'user-1' }) as any)).toBe(false);
    expect(ability.can('read', 'Subject')).toBe(false);
    expect(ability.can('read', 'InstrumentRecord')).toBe(false);
  });

  it('should allow group manager to manage their group', () => {
    const payload = {
      additionalPermissions: undefined,
      basePermissionLevel: 'GROUP_MANAGER',
      firstName: 'Test',
      groups: [{ id: 'group-1' }],
      id: 'user-1',
      lastName: 'User',
      permissions: [] as any,
      username: 'admin-user'
    };

    const ability = abilityFactory.createForPayload(payload as any, []);

    expect(ability.can('manage', subject('Group', { id: 'group-1' }) as any)).toBe(true);
    expect(ability.can('manage', subject('Group', { id: 'group-2' }) as any)).toBe(false);
  });

  // CASL 7 treats conditions that semantically match everything as no conditions at all, which in a
  // `where` means no restriction. These pin that a group condition, even over no groups, is not one.
  it.each([
    ['InstrumentRecord', ['group-1', 'group-2'], { groupId: { in: ['group-1', 'group-2'] } }],
    ['Session', ['group-1', 'group-2'], { groupId: { in: ['group-1', 'group-2'] } }],
    ['Subject', ['group-1', 'group-2'], { groupIds: { hasSome: ['group-1', 'group-2'] } }],
    ['User', ['group-1', 'group-2'], { groupIds: { hasSome: ['group-1', 'group-2'] } }],
    ['InstrumentRecord', [], { groupId: { in: [] } }],
    ['Subject', [], { groupIds: { hasSome: [] } }]
  ] as const)("should confine a group manager's %s query to the groups %j", (modelName, groupIds, condition) => {
    const ability = abilityFactory.createForPayload(
      {
        additionalPermissions: undefined,
        basePermissionLevel: 'GROUP_MANAGER',
        firstName: 'Test',
        groups: groupIds.map((id) => ({ id })),
        id: 'user-1',
        lastName: 'User',
        username: 'manager-user'
      } as any,
      []
    );

    expect(accessibleQuery(ability, 'read', modelName)).toStrictEqual({ OR: [condition] });
  });

  it('should restrict series deletion to the manager group', () => {
    const ability = abilityFactory.createForPayload(
      {
        additionalPermissions: undefined,
        basePermissionLevel: 'GROUP_MANAGER',
        firstName: 'Test',
        groups: [{ id: 'group-1' }],
        id: 'user-1',
        lastName: 'User',
        username: 'manager-user'
      } as any,
      []
    );

    expect(ability.can('delete', subject('Instrument', { seriesGroupId: 'group-1' }) as any)).toBe(true);
    expect(ability.can('delete', subject('Instrument', { seriesGroupId: 'group-2' }) as any)).toBe(false);
    expect(ability.can('delete', subject('Instrument', { seriesGroupId: null }) as any)).toBe(false);
    expect(ability.can('create', 'Instrument')).toBe(true);
    expect(ability.can('manage', 'Instrument')).toBe(false);
  });
  it('should allow standard user to read their own user info', () => {
    const payload = {
      additionalPermissions: undefined,
      basePermissionLevel: 'STANDARD',
      firstName: 'Test',
      groups: [{ id: 'group-1' }],
      id: 'user-1',
      lastName: 'User',
      permissions: [] as any,
      username: 'standard-user'
    };

    const ability = abilityFactory.createForPayload(payload as any, []);

    expect(ability.can('read', subject('User', { id: 'user-1' }) as any)).toBe(true);
    expect(ability.can('read', subject('User', { id: 'user-2' }) as any)).toBe(false);
  });

  describe('as docs/en/5-reference/5.1-security.md describes a standard user', () => {
    let ability: AppAbility;

    beforeEach(() => {
      ability = abilityFactory.createForPayload(
        {
          additionalPermissions: undefined,
          basePermissionLevel: 'STANDARD',
          firstName: 'Test',
          groups: [{ id: 'group-1' }],
          id: 'user-1',
          lastName: 'User',
          username: 'standard-user'
        } as any,
        []
      );
    });

    it('should grant only the permissions the page lists, so the page cannot understate the role', () => {
      const permissions = $AppSubjectName.options.flatMap((subjectName) => {
        return $AppAction.options
          .filter((action) => ability.can(action, subjectName))
          .map((action) => `${action} ${subjectName}`);
      });
      expect(permissions).toStrictEqual([
        'read Group',
        'read Instrument',
        'create InstrumentRecord',
        'create Session',
        'read Session',
        'create Subject',
        'read Subject',
        'read User'
      ]);
    });

    it.each(['Group', 'Session', 'Subject'] as const)(
      'should confine reading a %s to the groups the user belongs to',
      (subjectName) => {
        const { inGroup, outOfGroup } = GROUP_SCOPED_ROWS[subjectName];
        expect(ability.can('read', subject(subjectName, inGroup) as any)).toBe(true);
        expect(ability.can('read', subject(subjectName, outOfGroup) as any)).toBe(false);
      }
    );
  });

  it('should scope standard user instrument record file uploads to their groups', () => {
    const payload = {
      additionalPermissions: undefined,
      basePermissionLevel: 'STANDARD',
      firstName: 'Test',
      groups: [{ id: 'group-1' }],
      id: 'user-1',
      lastName: 'User',
      permissions: [] as any,
      username: 'standard-user'
    };

    const ability = abilityFactory.createForPayload(payload as any, []);

    expect(ability.can('create', subject('InstrumentRecordFile', { groupId: 'group-1' }) as any)).toBe(true);
    expect(ability.can('create', subject('InstrumentRecordFile', { groupId: 'group-2' }) as any)).toBe(false);
    expect(ability.can('read', subject('InstrumentRecordFile', { groupId: 'group-1' }) as any)).toBe(false);
  });

  it('should scope group manager instrument record file uploads to their groups', () => {
    const payload = {
      additionalPermissions: undefined,
      basePermissionLevel: 'GROUP_MANAGER',
      firstName: 'Test',
      groups: [{ id: 'group-1' }],
      id: 'user-1',
      lastName: 'User',
      permissions: [] as any,
      username: 'manager-user'
    };

    const ability = abilityFactory.createForPayload(payload as any, []);

    expect(ability.can('create', subject('InstrumentRecordFile', { groupId: 'group-1' }) as any)).toBe(true);
    expect(ability.can('create', subject('InstrumentRecordFile', { groupId: 'group-2' }) as any)).toBe(false);
  });

  it.each(Object.entries(GROUP_SCOPED_ROWS))(
    'should confine a granted %s permission to the group it names',
    (subjectName, { inGroup, outOfGroup }) => {
      const ability = abilityFactory.createForPayload(
        {
          additionalPermissions: [{ action: 'read', groupId: 'group-1', subject: subjectName }],
          basePermissionLevel: null,
          firstName: 'Test',
          groups: [],
          id: 'user-1',
          lastName: 'User',
          username: 'granted-user'
        } as any,
        []
      );

      expect(ability.can('read', subject(subjectName, inGroup) as any)).toBe(true);
      expect(ability.can('read', subject(subjectName, outOfGroup) as any)).toBe(false);
    }
  );

  it('should apply an unscoped grant to every group, as every grant was before scoping existed', () => {
    const ability = abilityFactory.createForPayload(
      {
        additionalPermissions: [{ action: 'read', groupId: null, subject: 'Subject' }],
        basePermissionLevel: null,
        firstName: 'Test',
        groups: [],
        id: 'user-1',
        lastName: 'User',
        username: 'granted-user'
      } as any,
      []
    );

    expect(ability.can('read', subject('Subject', { groupIds: ['group-1'] }) as any)).toBe(true);
    expect(ability.can('read', subject('Subject', { groupIds: ['group-2'] }) as any)).toBe(true);
    expect(ability.can('update', subject('Subject', { groupIds: ['group-1'] }) as any)).toBe(false);
  });

  it('should add a scoped grant on top of the base level without widening anything else', () => {
    const ability = abilityFactory.createForPayload(
      {
        additionalPermissions: [{ action: 'read', groupId: 'group-1', subject: 'InstrumentRecord' }],
        basePermissionLevel: 'STANDARD',
        firstName: 'Test',
        groups: [{ id: 'group-1' }],
        id: 'user-1',
        lastName: 'User',
        username: 'standard-user'
      } as any,
      []
    );

    expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-1' }) as any)).toBe(true);
    expect(ability.can('read', subject('Subject', { groupIds: ['group-1'] }) as any)).toBe(true);
    expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-2' }) as any)).toBe(false);
    expect(ability.can('manage', 'all')).toBe(false);
  });

  it('should refuse to build an ability from a stored grant confined to a group on a resource that cannot be', () => {
    const build = () => {
      return abilityFactory.createForPayload(
        {
          additionalPermissions: [{ action: 'read', groupId: 'group-1', subject: 'Instrument' }],
          basePermissionLevel: null,
          firstName: 'Test',
          groups: [],
          id: 'user-1',
          lastName: 'User',
          username: 'granted-user'
        } as any,
        []
      );
    };

    expect(build).toThrow("Cannot confine permission 'read Instrument' to groups [group-1]");
  });

  // `accessibleQuery` throws a CASL ForbiddenError, rather than returning a restrictive filter, when
  // an ability carries no rule for the subject at all -- which surfaces as a 500 rather than a 403.
  // `InstrumentRecordsService.find` calls it for 'Session' whenever a subjectId is given, so this
  // pins the grant it depends on: removing `read Session` from a level fails here, not in production.
  it.each(['ADMIN', 'GROUP_MANAGER', 'STANDARD'])(
    'should grant %s a read rule for Session, which the record username lookup requires',
    (basePermissionLevel) => {
      const payload = {
        additionalPermissions: undefined,
        basePermissionLevel,
        firstName: 'Test',
        groups: [{ id: 'group-1' }],
        id: 'user-1',
        lastName: 'User',
        permissions: [] as any,
        username: 'some-user'
      };

      const ability = abilityFactory.createForPayload(payload as any, []);

      expect(accessibleQuery(ability, 'read', 'Session')).toBeDefined();
    }
  );
  describe('permission set rules', () => {
    const holderPayload = (groupIds: string[], overrides: object = {}) => ({
      additionalPermissions: [],
      basePermissionLevel: 'STANDARD',
      firstName: 'Test',
      groups: groupIds.map((id) => ({ id })),
      id: 'user-1',
      lastName: 'User',
      username: 'holder',
      ...overrides
    });

    it.each(Object.entries(GROUP_SCOPED_ROWS))(
      "should confine a %s rule scoped to the holder's groups to those groups",
      (subjectName, { inGroup, outOfGroup }) => {
        const ability = abilityFactory.createForPayload(holderPayload(['group-1']) as any, [
          { action: 'read', scope: 'HOLDER_GROUPS', subject: subjectName as GroupScopableSubjectName }
        ]);

        expect(ability.can('read', subject(subjectName, inGroup) as any)).toBe(true);
        expect(ability.can('read', subject(subjectName, outOfGroup) as any)).toBe(false);
      }
    );

    it("should reach every one of the holder's groups, not only the first", () => {
      const ability = abilityFactory.createForPayload(holderPayload(['group-1', 'group-2']) as any, [
        { action: 'read', scope: 'HOLDER_GROUPS', subject: 'InstrumentRecord' }
      ]);

      expect(accessibleQuery(ability, 'read', 'InstrumentRecord')).toStrictEqual({
        OR: [{ groupId: { in: ['group-1', 'group-2'] } }]
      });
    });

    it('should apply a rule scoped to every group to rows in groups the holder is not in', () => {
      const ability = abilityFactory.createForPayload(holderPayload(['group-1']) as any, [
        { action: 'read', scope: 'ALL_GROUPS', subject: 'InstrumentRecord' }
      ]);

      expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-1' }) as any)).toBe(true);
      expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-2' }) as any)).toBe(true);
      expect(ability.can('update', subject('InstrumentRecord', { groupId: 'group-1' }) as any)).toBe(false);
    });

    it("should match nothing for a holder in no group when a rule is scoped to the holder's groups", () => {
      const ability = abilityFactory.createForPayload(holderPayload([], { basePermissionLevel: null }) as any, [
        { action: 'read', scope: 'HOLDER_GROUPS', subject: 'InstrumentRecord' }
      ]);

      expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-1' }) as any)).toBe(false);
      expect(accessibleQuery(ability, 'read', 'InstrumentRecord')).toStrictEqual({ OR: [{ groupId: { in: [] } }] });
    });

    it("should refuse to build an ability from a stored rule scoped to the holder's groups on a resource no group owns", () => {
      const build = () => {
        return abilityFactory.createForPayload(holderPayload(['group-1']) as any, [
          { action: 'read', scope: 'HOLDER_GROUPS', subject: 'Instrument' }
        ]);
      };

      expect(build).toThrow("Cannot confine permission set rule 'read Instrument' to groups [group-1]");
    });

    it('should apply the set alongside custom grants and the base level, widening nothing else', () => {
      const ability = abilityFactory.createForPayload(
        holderPayload(['group-1'], {
          additionalPermissions: [{ action: 'read', groupId: 'group-1', subject: 'Assignment' }]
        }) as any,
        [{ action: 'read', scope: 'HOLDER_GROUPS', subject: 'InstrumentRecord' }]
      );

      expect(ability.can('read', subject('InstrumentRecord', { groupId: 'group-1' }) as any)).toBe(true);
      expect(ability.can('read', subject('Assignment', { groupId: 'group-1' }) as any)).toBe(true);
      expect(ability.can('read', subject('Subject', { groupIds: ['group-1'] }) as any)).toBe(true);
      expect(ability.can('manage', 'all')).toBe(false);
    });

    it('should ignore the set for a holder owing a password reset, who may only read themselves', () => {
      const ability = abilityFactory.createForPayload(holderPayload(['group-1'], { mustResetPassword: true }) as any, [
        { action: 'read', scope: 'ALL_GROUPS', subject: 'Subject' }
      ]);

      expect(ability.can('read', 'Subject')).toBe(false);
      expect(ability.can('read', subject('User', { id: 'user-1' }) as any)).toBe(true);
    });
  });
});
