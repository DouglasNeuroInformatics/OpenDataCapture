import { LoggingService } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { ConflictException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Group } from '@opendatacapture/schemas/group';
import type { BasePermissionLevel } from '@opendatacapture/schemas/user';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { AbilityFactory } from '@/auth/ability.factory';
import { createAppAbility } from '@/auth/ability.utils';
import { ROUTE_ACCESS_METADATA_KEY } from '@/core/decorators/route-access.decorator';
import type { ProtectedRoutePermissionSet } from '@/core/decorators/route-access.decorator';

import { GroupsController } from '../groups.controller';
import { GroupsService } from '../groups.service';

const createAbility = () => createAppAbility([{ action: 'read', subject: 'Group' }]);

const currentUser = { ability: createAppAbility([{ action: 'manage', subject: 'all' }]), id: 'admin-1' } as RequestUser;

describe('GroupsController', () => {
  let groupsController: GroupsController;
  let groupsService: MockedInstance<GroupsService>;
  let auditLogger: MockedInstance<AuditLogger>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [GroupsController],
      providers: [MockFactory.createForService(GroupsService), MockFactory.createForService(AuditLogger)]
    }).compile();
    groupsController = moduleRef.get(GroupsController);
    groupsService = moduleRef.get(GroupsService);
    auditLogger = moduleRef.get(AuditLogger);
  });

  it('should be defined', () => {
    expect(groupsController).toBeDefined();
  });

  describe('create', () => {
    beforeEach(() => {
      groupsService.create.mockResolvedValue({ id: 'group-1', name: 'Test Group' });
    });

    it('should pass the provided object to the groups service', async () => {
      await groupsController.create({ name: 'Test Group', type: 'CLINICAL' }, currentUser);
      expect(groupsService.create.mock.lastCall?.[0]).toMatchObject({ name: 'Test Group' });
    });

    it('should record who created the group, in the new group, since the service records nothing', async () => {
      await expect(groupsController.create({ name: 'Test Group', type: 'CLINICAL' }, currentUser)).resolves.toEqual({
        id: 'group-1',
        name: 'Test Group'
      });
      expect(auditLogger.log).toHaveBeenCalledExactlyOnceWith('CREATE', 'GROUP', {
        groupId: 'group-1',
        userId: currentUser.id
      });
    });

    it('should record no creation the service refused', async () => {
      groupsService.create.mockRejectedValueOnce(new ConflictException());
      await expect(groupsController.create({ name: 'Test Group', type: 'CLINICAL' }, currentUser)).rejects.toThrow(
        ConflictException
      );
      expect(auditLogger.log).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should return the array returned by the groups service', async () => {
      groupsService.findAll.mockResolvedValueOnce([{ name: 'Test Group' }]);
      await expect(groupsController.findAll()).resolves.toMatchObject([{ name: 'Test Group' }]);
    });

    it("should scope the listing to the current user's ability", async () => {
      const ability = createAbility();
      await groupsController.findAll(ability);
      expect(groupsService.findAll).toHaveBeenCalledWith({ ability });
    });
  });

  // What `JwtAuthGuard` itself computes for these routes: the declared access, evaluated against a
  // whole role's ability. A group manager's `manage Group` rule is conditioned on their own groups,
  // but the guard checks the subject type, for which CASL ignores conditions -- so the previous
  // `create Group` declaration admitted every group manager (#1468), and any `Group` action on the
  // archive routes would let one take their own group out of service.
  describe.each(['archiveById', 'create', 'unarchiveById'] as const)('route access for %s', (handler) => {
    const abilityFor = (basePermissionLevel: BasePermissionLevel) => {
      return new AbilityFactory(MockFactory.createMock(LoggingService) as unknown as LoggingService).createForPayload(
        {
          basePermissionLevel,
          firstName: 'Test',
          groups: [{ id: 'group-1' }] as Group[],
          id: 'user-1',
          kind: 'login',
          lastName: 'User',
          // This suite is testing basePermissionLevel-driven access, not the forced-reset ability,
          // which would short-circuit every case below to `read User self` regardless of the role.
          mustResetPassword: false,
          username: 'test-user'
        },
        []
      );
    };

    // `@RouteAccess` stores its metadata on the handler itself, which is what the guard reads
    // through `context.getHandler()`.
    const { action, subject } = new Reflector().get<ProtectedRoutePermissionSet>(
      ROUTE_ACCESS_METADATA_KEY,
      Object.getOwnPropertyDescriptor(GroupsController.prototype, handler)!.value
    );

    it('should refuse a group manager, who may otherwise manage the groups they belong to', () => {
      expect(abilityFor('GROUP_MANAGER').can(action, subject)).toBe(false);
    });

    it('should refuse a standard user', () => {
      expect(abilityFor('STANDARD').can(action, subject)).toBe(false);
    });

    it('should allow an administrator', () => {
      expect(abilityFor('ADMIN').can(action, subject)).toBe(true);
    });
  });

  describe('findById', () => {
    it('should return the value provided by the groups service ', async () => {
      groupsService.findById.mockResolvedValueOnce({ name: 'Test Group' });
      await expect(groupsController.findById('123')).resolves.toMatchObject({
        name: 'Test Group'
      });
    });

    it("should scope the lookup to the current user's ability", async () => {
      const ability = createAbility();
      await groupsController.findById('123', ability);
      expect(groupsService.findById).toHaveBeenCalledWith('123', { ability });
    });
  });

  describe('archiveById', () => {
    it('should forward the caller, whose id the audit log records', async () => {
      const currentUser = { ability: createAbility(), id: 'admin-1' } as RequestUser;
      await groupsController.archiveById('123', currentUser);
      expect(groupsService.archiveById).toHaveBeenCalledWith('123', currentUser);
    });

    it('should return the group archived by the groups service', async () => {
      groupsService.archiveById.mockResolvedValueOnce({ name: 'Test Group' });
      await expect(groupsController.archiveById('123', {} as RequestUser)).resolves.toMatchObject({
        name: 'Test Group'
      });
    });
  });

  describe('unarchiveById', () => {
    it('should forward the caller, whose id the audit log records', async () => {
      const currentUser = { ability: createAbility(), id: 'admin-1' } as RequestUser;
      await groupsController.unarchiveById('123', currentUser);
      expect(groupsService.unarchiveById).toHaveBeenCalledWith('123', currentUser);
    });

    it('should return the group unarchived by the groups service', async () => {
      groupsService.unarchiveById.mockResolvedValueOnce({ name: 'Test Group' });
      await expect(groupsController.unarchiveById('123', {} as RequestUser)).resolves.toMatchObject({
        name: 'Test Group'
      });
    });
  });

  describe('updateById', () => {
    it('should forward the update with the current user, so it is scoped and recorded', async () => {
      await groupsController.updateById('123', { name: 'Renamed Group' }, currentUser);
      expect(groupsService.updateById).toHaveBeenCalledWith('123', { name: 'Renamed Group' }, currentUser);
    });

    it('should return the group updated by the groups service', async () => {
      groupsService.updateById.mockResolvedValueOnce({ name: 'Renamed Group' });
      await expect(groupsController.updateById('123', { name: 'Renamed Group' }, currentUser)).resolves.toMatchObject({
        name: 'Renamed Group'
      });
    });
  });
});
