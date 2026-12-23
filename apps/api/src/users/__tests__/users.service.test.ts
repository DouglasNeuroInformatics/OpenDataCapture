import { ConfigService, CryptoService, getModelToken } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { estimatePasswordStrength } from '@douglasneuroinformatics/libpasswd';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Permissions } from '@opendatacapture/schemas/core';
import type { $UpdateUserPermissionsData } from '@opendatacapture/schemas/user';
import { pwnedPassword } from 'hibp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { AuditLogger } from '@/audit/audit.logger';
import { accessibleQuery, createAppAbility } from '@/auth/ability.utils';

import { GroupsService } from '../../groups/groups.service';
import { PermissionSetsService } from '../../permission-sets/permission-sets.service';
import { UsersService } from '../users.service';

vi.mock('hibp', () => ({ pwnedPassword: vi.fn() }));
vi.mock('@douglasneuroinformatics/libpasswd', () => ({ estimatePasswordStrength: vi.fn() }));

const admin = {
  ability: createAppAbility([{ action: 'manage', subject: 'all' }]),
  id: 'admin-1'
} as RequestUser;

/** What signing a token reads of its holder: each group's token fields and archive date, and the permission set. */
const TOKEN_HOLDER_INCLUDE = {
  groups: { select: { archivedAt: true, id: true, name: true, settings: true, type: true } },
  permissionSet: true
};

const baseUser = {
  basePermissionLevel: 'STANDARD' as const,
  firstName: 'Jane',
  groupIds: [],
  lastName: 'Doe',
  password: 'jf8&Kd0!mZq2wLx',
  username: 'jane.doe'
};

describe('UsersService', () => {
  let usersService: UsersService;
  let userModel: MockedInstance<Model<'User'>>;
  let auditLogger: MockedInstance<AuditLogger>;
  let configService: MockedInstance<ConfigService>;
  let cryptoService: MockedInstance<CryptoService>;
  let groupsService: MockedInstance<GroupsService>;
  let permissionSetsService: MockedInstance<PermissionSetsService>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        MockFactory.createForModelToken(getModelToken('User')),
        MockFactory.createForService(AuditLogger),
        MockFactory.createForService(ConfigService),
        MockFactory.createForService(CryptoService),
        MockFactory.createForService(GroupsService),
        MockFactory.createForService(PermissionSetsService)
      ]
    }).compile();
    userModel = moduleRef.get(getModelToken('User'));
    usersService = moduleRef.get(UsersService);
    auditLogger = moduleRef.get(AuditLogger);
    configService = moduleRef.get(ConfigService);
    cryptoService = moduleRef.get(CryptoService);
    groupsService = moduleRef.get(GroupsService);
    permissionSetsService = moduleRef.get(PermissionSetsService);

    userModel.exists.mockResolvedValue(false);
    userModel.create.mockResolvedValue({});
    cryptoService.hashPassword.mockResolvedValue('hashed-password');
    configService.get.mockReturnValue(true);
    // By default the password is strong and has not appeared in a breach.
    (estimatePasswordStrength as Mock).mockReturnValue({ feedback: {}, score: 4, success: true });
    (pwnedPassword as Mock).mockResolvedValue(0);
  });

  describe('checkUsernameExists', () => {
    it('should report success when an accessible user has the username', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1', username: 'jane.doe' });
      await expect(usersService.checkUsernameExists('jane.doe')).resolves.toEqual({ success: true });
    });

    it('should report failure when no accessible user has the username', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await expect(usersService.checkUsernameExists('jane.doe')).resolves.toEqual({ success: false });
    });

    it('should scope the lookup to the caller ability, so it cannot probe users outside their groups', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await usersService.checkUsernameExists('jane.doe', { ability: admin.ability });
      expect(userModel.findFirst.mock.lastCall?.[0].where).toEqual({
        AND: [
          accessibleQuery(admin.ability, 'read', 'User'),
          { username: { equals: 'jane\\.doe', mode: 'insensitive' } }
        ]
      });
    });

    it('should escape every regex metacharacter, so the username is matched literally rather than as a pattern', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await usersService.checkUsernameExists('a$()*+.?[\\^{|]}b');
      expect(userModel.findFirst.mock.lastCall?.[0].where).toEqual({
        AND: [{}, { username: { equals: 'a\\$\\(\\)\\*\\+\\.\\?\\[\\\\\\^\\{\\|]}b', mode: 'insensitive' } }]
      });
    });

    it('should write a NUL byte as an escape, since MongoDB refuses a pattern holding one', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await usersService.checkUsernameExists('a\0.b');
      expect(userModel.findFirst.mock.lastCall?.[0].where).toEqual({
        AND: [{}, { username: { equals: 'a\\x00\\.b', mode: 'insensitive' } }]
      });
    });
  });

  describe('count', () => {
    it('should count only the users matching the filter that the caller can read', async () => {
      userModel.count.mockResolvedValue(3);
      await expect(usersService.count({ disabled: false }, { ability: admin.ability })).resolves.toBe(3);
      expect(userModel.count).toHaveBeenCalledWith({
        where: { AND: [accessibleQuery(admin.ability, 'read', 'User'), { disabled: false }] }
      });
    });

    it('should count every user when called without a filter or ability', async () => {
      userModel.count.mockResolvedValue(5);
      await expect(usersService.count()).resolves.toBe(5);
      expect(userModel.count).toHaveBeenCalledWith({ where: { AND: [{}, {}] } });
    });
  });

  describe('create', () => {
    it('should refuse a username that is already taken, before hashing anything', async () => {
      userModel.exists.mockResolvedValue(true);
      await expect(usersService.create({ ...baseUser })).rejects.toThrow(ConflictException);
      expect(cryptoService.hashPassword).not.toHaveBeenCalled();
    });

    it('should look for a taken username ignoring case, so two users cannot differ only by case', async () => {
      await usersService.create({ ...baseUser, username: 'Jane.Doe' });
      expect(userModel.exists).toHaveBeenCalledWith({ username: { equals: 'Jane\\.Doe', mode: 'insensitive' } });
    });

    it('should propagate a group lookup that finds nothing, so the user is never connected to it', async () => {
      groupsService.findById.mockRejectedValue(new NotFoundException());
      await expect(usersService.create({ ...baseUser, groupIds: ['group-1'] })).rejects.toThrow(NotFoundException);
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('should look up every group with the caller options, so no group outside their scope can be joined', async () => {
      groupsService.findById.mockImplementation((id: string) => Promise.resolve({ id }));
      await usersService.create({ ...baseUser, groupIds: ['group-1', 'group-2'] }, { ability: admin.ability });
      expect(groupsService.findById).toHaveBeenCalledTimes(2);
      expect(groupsService.findById).toHaveBeenCalledWith('group-1', { ability: admin.ability });
      expect(groupsService.findById).toHaveBeenCalledWith('group-2', { ability: admin.ability });
    });

    it('should connect the user to every requested group, so membership matches the request', async () => {
      groupsService.findById.mockImplementation((id: string) => Promise.resolve({ id }));
      await usersService.create({ ...baseUser, groupIds: ['group-1', 'group-2'] });
      expect(userModel.create.mock.lastCall?.[0].data.groups).toEqual({
        connect: [{ id: 'group-1' }, { id: 'group-2' }]
      });
    });

    it('should store the hashed password rather than the plaintext one', async () => {
      await usersService.create({ ...baseUser });
      expect(userModel.create.mock.lastCall?.[0].data).toMatchObject({ hashedPassword: 'hashed-password' });
      expect(userModel.create.mock.lastCall?.[0].data).not.toHaveProperty('password');
    });

    it('should omit the hashed password from the created user, so it never reaches the response', async () => {
      await usersService.create({ ...baseUser });
      expect(userModel.create.mock.lastCall?.[0].omit).toEqual({ hashedPassword: true });
    });

    it('should start the user with no additional permissions, so access comes only from their base level', async () => {
      await usersService.create({ ...baseUser });
      expect(userModel.create.mock.lastCall?.[0].data.additionalPermissions).toEqual([]);
    });

    it('should start the user with no permission set when none is requested', async () => {
      await usersService.create({ ...baseUser });
      expect(userModel.create.mock.lastCall?.[0].data.permissionSet).toBeUndefined();
      expect(permissionSetsService.findById).not.toHaveBeenCalled();
    });

    it('should link the requested permission set, looked up with the caller options', async () => {
      await usersService.create({ ...baseUser, permissionSetId: 'set-1' }, { ability: admin.ability });
      expect(permissionSetsService.findById).toHaveBeenCalledWith('set-1', { ability: admin.ability });
      expect(userModel.create.mock.lastCall?.[0].data.permissionSet).toEqual({ connect: { id: 'set-1' } });
    });

    it('should propagate a permission set lookup that finds nothing, so the user is never created', async () => {
      permissionSetsService.findById.mockRejectedValue(new NotFoundException());
      await expect(usersService.create({ ...baseUser, permissionSetId: 'set-1' })).rejects.toThrow(NotFoundException);
      expect(userModel.create).not.toHaveBeenCalled();
    });
  });

  describe('find', () => {
    beforeEach(() => {
      userModel.findMany.mockResolvedValue([{ id: 'user-1' }]);
    });

    it('should restrict the listing to members of the requested group', async () => {
      await expect(usersService.find({ groupId: 'group-1' }, { ability: admin.ability })).resolves.toEqual([
        { id: 'user-1' }
      ]);
      expect(userModel.findMany.mock.lastCall?.[0].where).toEqual({
        AND: [accessibleQuery(admin.ability, 'read', 'User'), { groupIds: { has: 'group-1' } }]
      });
    });

    it('should apply no group filter when none is requested', async () => {
      await usersService.find();
      expect(userModel.findMany.mock.lastCall?.[0].where).toEqual({ AND: [{}, { groupIds: undefined }] });
    });
  });

  describe('findById', () => {
    it('should return the user found within the caller read scope', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1' });
      await expect(usersService.findById('user-1', { ability: admin.ability })).resolves.toEqual({ id: 'user-1' });
      expect(userModel.findFirst.mock.lastCall?.[0]).toMatchObject({
        omit: { hashedPassword: true },
        where: { AND: [accessibleQuery(admin.ability, 'read', 'User')], id: 'user-1' }
      });
    });

    it('should throw when the user cannot be found', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await expect(usersService.findById('user-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findByUsername', () => {
    it('should omit the hashed password and the token generation by default, so neither leaks into a response', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1' });
      await usersService.findByUsername('jane.doe');
      expect(userModel.findFirst.mock.lastCall?.[0].omit).toEqual({ hashedPassword: true, tokenGenerationId: true });
    });

    it('should read the hashed password and the token generation together when asked, so a sign-in gets the generation of the password it proves', async () => {
      userModel.findFirst.mockResolvedValue({ hashedPassword: 'hashed', id: 'user-1' });
      await usersService.findByUsername('jane.doe', { includeSignInFields: true });
      expect(userModel.findFirst.mock.lastCall?.[0].omit).toEqual({ hashedPassword: false, tokenGenerationId: false });
    });

    it('should read only the group fields a token carries, so a group that grows cannot outgrow the request header', async () => {
      userModel.findFirst.mockResolvedValue(null);
      userModel.findMany.mockResolvedValue([{ id: 'user-1' }]);
      await usersService.findByUsername('jane.doe');
      expect(userModel.findFirst.mock.lastCall?.[0].include).toStrictEqual(TOKEN_HOLDER_INCLUDE);
      expect(userModel.findMany.mock.lastCall?.[0].include).toStrictEqual(TOKEN_HOLDER_INCLUDE);
    });

    it('should throw when no accessible user has the username', async () => {
      userModel.findFirst.mockResolvedValue(null);
      userModel.findMany.mockResolvedValue([]);
      await expect(usersService.findByUsername('jane.doe')).rejects.toThrow(NotFoundException);
    });

    it('should prefer an exact-case match, so users differing only by case each stay reachable', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1', username: 'jane.doe' });
      await expect(usersService.findByUsername('jane.doe')).resolves.toMatchObject({ id: 'user-1' });
      expect(userModel.findMany).not.toHaveBeenCalled();
    });

    it('should fall back to the one user matching ignoring case, so the case typed does not matter', async () => {
      userModel.findFirst.mockResolvedValue(null);
      userModel.findMany.mockResolvedValue([{ id: 'user-1', username: 'jane.doe' }]);
      await expect(usersService.findByUsername('Jane.Doe', { ability: admin.ability })).resolves.toMatchObject({
        id: 'user-1'
      });
      expect(userModel.findMany.mock.lastCall?.[0].where).toEqual({
        AND: [
          accessibleQuery(admin.ability, 'read', 'User'),
          { username: { equals: 'Jane\\.Doe', mode: 'insensitive' } }
        ]
      });
    });

    it('should refuse a username matching several users only when ignoring case, rather than guess between them', async () => {
      userModel.findFirst.mockResolvedValue(null);
      userModel.findMany.mockResolvedValue([{ id: 'user-1' }, { id: 'user-2' }]);
      await expect(usersService.findByUsername('JANE.DOE')).rejects.toThrow(ConflictException);
    });
  });

  describe('findTokenHolder', () => {
    it('should read the user by id alone, so one whose own rules do not let them read themselves is still found', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1' });
      await expect(usersService.findTokenHolder('user-1')).resolves.toMatchObject({ id: 'user-1' });
      expect(userModel.findFirst.mock.lastCall?.[0].where).toStrictEqual({ id: 'user-1' });
    });

    it('should read what reissuing a token takes, and of the groups only what signing one at login reads', async () => {
      userModel.findFirst.mockResolvedValue({ id: 'user-1' });
      await usersService.findTokenHolder('user-1');
      expect(userModel.findFirst.mock.lastCall?.[0]).toMatchObject({ omit: { tokenGenerationId: false } });
      expect(userModel.findFirst.mock.lastCall?.[0].include).toStrictEqual(TOKEN_HOLDER_INCLUDE);
    });

    it('should throw when the user no longer exists', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await expect(usersService.findTokenHolder('user-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create (password policy)', () => {
    it('creates the user when the password is strong, unique, and not breached', async () => {
      await usersService.create({ ...baseUser });
      expect(userModel.create).toHaveBeenCalledOnce();
      expect(cryptoService.hashPassword).toHaveBeenCalledWith(baseUser.password);
    });

    it('rejects a weak password with the INSUFFICIENT_PASSWORD_STRENGTH code', async () => {
      (estimatePasswordStrength as Mock).mockReturnValue({ feedback: {}, score: 1, success: false });
      await expect(usersService.create({ ...baseUser })).rejects.toMatchObject({
        response: { code: 'INSUFFICIENT_PASSWORD_STRENGTH' }
      });
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('rejects a password equal to the username (ignoring case) with the PASSWORD_MATCHES_USERNAME code', async () => {
      await expect(
        usersService.create({ ...baseUser, password: 'Jane.Doe', username: 'jane.doe' })
      ).rejects.toMatchObject({ response: { code: 'PASSWORD_MATCHES_USERNAME' } });
      // The username check should short-circuit before any network call.
      expect(pwnedPassword).not.toHaveBeenCalled();
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('rejects a breached password with the PASSWORD_IN_DATA_BREACH code', async () => {
      (pwnedPassword as Mock).mockResolvedValue(42);
      await expect(usersService.create({ ...baseUser })).rejects.toMatchObject({
        response: { code: 'PASSWORD_IN_DATA_BREACH' }
      });
      expect(userModel.create).not.toHaveBeenCalled();
    });

    it('fails open and allows the password when the breach check is unreachable', async () => {
      (pwnedPassword as Mock).mockRejectedValue(new Error('network unreachable'));
      await usersService.create({ ...baseUser });
      expect(userModel.create).toHaveBeenCalledOnce();
    });

    it('should not contact Have I Been Pwned when the breach check is disabled, so an offline instance never waits on it', async () => {
      configService.get.mockReturnValue(false);
      await usersService.create({ ...baseUser });
      expect(pwnedPassword).not.toHaveBeenCalled();
      expect(userModel.create).toHaveBeenCalledOnce();
    });

    it('should persist mustResetPassword, so a generated password forces a reset at first sign-in', async () => {
      await usersService.create({ ...baseUser, mustResetPassword: true });
      expect(userModel.create.mock.lastCall?.[0]).toMatchObject({ data: { mustResetPassword: true } });
    });
  });

  describe('updateById', () => {
    const storedUser = {
      additionalPermissions: [
        { action: 'read', groupId: 'group-1', subject: 'Subject' },
        { action: 'read', groupId: 'group-2', subject: 'Subject' },
        { action: 'create', groupId: null, subject: 'Instrument' }
      ],
      groupIds: ['group-1', 'group-2'],
      id: 'user-1',
      username: 'jane.doe'
    };

    beforeEach(() => {
      userModel.findFirst.mockResolvedValue(storedUser);
      userModel.update.mockResolvedValue(storedUser);
    });

    it('should drop the grants confined to a group the user is leaving, and keep every other one', async () => {
      await usersService.updateById('user-1', { groupIds: ['group-1'] }, admin);
      expect(userModel.update.mock.lastCall?.[0].data.additionalPermissions).toEqual([
        { action: 'read', groupId: 'group-1', subject: 'Subject' },
        { action: 'create', groupId: null, subject: 'Instrument' }
      ]);
    });

    it('should read the grants after the password is validated and hashed, so a permission change made meanwhile is not overwritten', async () => {
      await usersService.updateById('user-1', { groupIds: ['group-1'], password: 'jf8&Kd0!mZq2wLx' }, admin);
      const [, grantsRead] = userModel.findFirst.mock.invocationCallOrder;
      expect(userModel.findFirst).toHaveBeenCalledTimes(2);
      expect(grantsRead).toBeGreaterThan(cryptoService.hashPassword.mock.invocationCallOrder[0]!);
      expect(grantsRead).toBeGreaterThan((estimatePasswordStrength as Mock).mock.invocationCallOrder[0]!);
      expect(grantsRead).toBeLessThan(userModel.update.mock.invocationCallOrder[0]!);
    });

    it('should write the grants read last, not those read when the user was first looked up', async () => {
      userModel.findFirst.mockResolvedValueOnce({ additionalPermissions: [], id: 'user-1', username: 'jane.doe' });
      await usersService.updateById('user-1', { groupIds: ['group-1'] }, admin);
      expect(userModel.update.mock.lastCall?.[0].data.additionalPermissions).toEqual([
        { action: 'read', groupId: 'group-1', subject: 'Subject' },
        { action: 'create', groupId: null, subject: 'Instrument' }
      ]);
    });

    it('should leave the grants alone when the groups are not being changed', async () => {
      await usersService.updateById('user-1', { firstName: 'Janet' }, admin);
      expect(userModel.update.mock.lastCall?.[0].data.additionalPermissions).toBeUndefined();
    });

    it('should refuse an administrator disabling their own account, so the last one cannot lock every admin out', async () => {
      await expect(usersService.updateById(admin.id, { disabled: true }, admin)).rejects.toThrow(ForbiddenException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it.each(['GROUP_MANAGER', 'STANDARD', null] as const)(
      'should refuse an administrator setting their own level to %s, so the last one cannot lock every admin out',
      async (basePermissionLevel) => {
        await expect(usersService.updateById(admin.id, { basePermissionLevel }, admin)).rejects.toThrow(
          ForbiddenException
        );
        expect(userModel.update).not.toHaveBeenCalled();
      }
    );

    it('should save an administrator editing their own account, since the admin form sends `disabled: false` on every save', async () => {
      await usersService.updateById(admin.id, { disabled: false, firstName: 'Janet' }, admin);
      expect(userModel.update).toHaveBeenCalledOnce();
    });

    it('should hash a new password and never write the plaintext one', async () => {
      await usersService.updateById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, admin);
      expect(cryptoService.hashPassword).toHaveBeenCalledWith('jf8&Kd0!mZq2wLx');
      expect(userModel.update.mock.lastCall?.[0].data).toMatchObject({ hashedPassword: 'hashed-password' });
      expect(userModel.update.mock.lastCall?.[0].data).not.toHaveProperty('password');
    });

    it('should refuse renaming to a username another user holds in any case', async () => {
      userModel.exists.mockResolvedValue(true);
      await expect(usersService.updateById('user-1', { username: 'Jane.Doe' }, admin)).rejects.toThrow(
        ConflictException
      );
      expect(userModel.exists).toHaveBeenCalledWith({
        id: { not: 'user-1' },
        username: { equals: 'Jane\\.Doe', mode: 'insensitive' }
      });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should not check for a taken username when the username is not being changed', async () => {
      await usersService.updateById('user-1', { firstName: 'Janet' }, admin);
      expect(userModel.exists).not.toHaveBeenCalled();
    });

    it('should check a new password against the stored username when the username is not being changed', async () => {
      await expect(usersService.updateById('user-1', { password: 'Jane.Doe' }, admin)).rejects.toMatchObject({
        response: { code: 'PASSWORD_MATCHES_USERNAME' }
      });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should check a new password against the incoming username when the username is being changed', async () => {
      await expect(
        usersService.updateById('user-1', { password: 'New.Name', username: 'new.name' }, admin)
      ).rejects.toMatchObject({ response: { code: 'PASSWORD_MATCHES_USERNAME' } });
    });

    it('should throw NotFoundException when the user does not exist or cannot be updated by the caller, rather than a server error', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await expect(usersService.updateById('user-1', { firstName: 'Janet' }, admin)).rejects.toThrow(NotFoundException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should look the user up with the same scope the write uses, so an update the caller cannot make is not found', async () => {
      await usersService.updateById('user-1', { firstName: 'Janet' }, admin);
      expect(userModel.findFirst.mock.calls[0]?.[0]?.where).toEqual(userModel.update.mock.lastCall?.[0].where);
    });

    it('should record the fields the update changed, naming the user it changed', async () => {
      userModel.update.mockResolvedValue({ ...storedUser, groupIds: ['group-2', 'group-1'], username: 'janet.doe' });
      await usersService.updateById('user-1', { groupIds: ['group-2', 'group-1'], username: 'janet.doe' }, admin);
      expect(auditLogger.logUpdate).toHaveBeenCalledWith('USER', ['username'], {
        groupId: null,
        metadata: { targetUserId: 'user-1' },
        userId: admin.id
      });
    });

    it('should read a flag no write has set as false, so resubmitting the form unchanged records nothing', async () => {
      userModel.findFirst.mockResolvedValue({ ...storedUser, disabled: null, mustResetPassword: null });
      userModel.update.mockResolvedValue({ ...storedUser, disabled: false, mustResetPassword: false });
      await usersService.updateById('user-1', { disabled: false, mustResetPassword: false }, admin);
      expect(auditLogger.logUpdate.mock.lastCall?.[1]).toEqual([]);
    });

    it('should name a new password as changed, though neither row carries it', async () => {
      userModel.update.mockResolvedValue(storedUser);
      await usersService.updateById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, admin);
      expect(auditLogger.logUpdate.mock.lastCall?.[1]).toEqual(['password']);
    });

    it('should record no update that the service refused', async () => {
      await expect(usersService.updateById(admin.id, { disabled: true }, admin)).rejects.toThrow(ForbiddenException);
      expect(auditLogger.logUpdate).not.toHaveBeenCalled();
    });

    it('should remove the permission set of a user promoted to administrator, who already holds every permission', async () => {
      await usersService.updateById('user-1', { basePermissionLevel: 'ADMIN' }, admin);
      expect(userModel.update.mock.lastCall?.[0].data.permissionSet).toEqual({ disconnect: true });
    });

    it.each(['GROUP_MANAGER', 'STANDARD', undefined] as const)(
      'should leave the permission set alone when the level becomes %s',
      async (basePermissionLevel) => {
        await usersService.updateById('user-1', { basePermissionLevel, firstName: 'Janet' }, admin);
        expect(userModel.update.mock.lastCall?.[0].data.permissionSet).toBeUndefined();
      }
    );

    it('should let an administrator disable and demote another user', async () => {
      await usersService.updateById('user-1', { basePermissionLevel: 'STANDARD', disabled: true }, admin);
      expect(userModel.update.mock.lastCall?.[0].data).toMatchObject({
        basePermissionLevel: 'STANDARD',
        disabled: true
      });
    });

    it.each([{ password: 'jf8&Kd0!mZq2wLx' }, { disabled: true }, { mustResetPassword: true }])(
      'should start a new token generation on an update of %o, so no token issued before it can be renewed',
      async (data) => {
        await usersService.updateById('user-1', data, admin);
        expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).toEqual(
          expect.stringMatching(/^[0-9a-f-]{36}$/)
        );
      }
    );

    it.each([{ disabled: false }, { mustResetPassword: false }, { firstName: 'Janet' }, { groupIds: ['group-1'] }])(
      'should keep the token generation on an update of %o, which a renewal picks up by reading the user again',
      async (data) => {
        await usersService.updateById('user-1', data, admin);
        expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).toBeUndefined();
      }
    );
  });

  describe('archiveById', () => {
    beforeEach(() => {
      userModel.exists.mockResolvedValue(true);
      userModel.update.mockResolvedValue({});
    });

    it('should throw NotFoundException when the user does not exist or cannot be updated by the caller, rather than a server error', async () => {
      userModel.exists.mockResolvedValue(false);
      await expect(usersService.archiveById('user-1', admin)).rejects.toThrow(NotFoundException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should refuse an administrator archiving their own account, so the last one cannot remove every admin', async () => {
      await expect(usersService.archiveById(admin.id, admin)).rejects.toThrow(ForbiddenException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should set archivedAt instead of deleting the record', async () => {
      await usersService.archiveById('user-1', admin);
      expect(userModel.update.mock.lastCall?.[0].data.archivedAt).toBeInstanceOf(Date);
      expect(userModel.update.mock.lastCall?.[0].where).toMatchObject({ id: 'user-1' });
    });

    it('should start a new token generation in the same write, so unarchiving the account does not revive its tokens', async () => {
      await usersService.archiveById('user-1', admin);
      expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).toEqual(
        expect.stringMatching(/^[0-9a-f-]{36}$/)
      );
    });

    it('should start a different token generation each time', async () => {
      await usersService.archiveById('user-1', admin);
      const first: unknown = userModel.update.mock.lastCall?.[0].data.tokenGenerationId;
      await usersService.archiveById('user-1', admin);
      expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).not.toBe(first);
    });

    it('should record the archive as an archive, so the Archive filter finds it beside instruments', async () => {
      await usersService.archiveById('user-1', admin);
      expect(auditLogger.log).toHaveBeenCalledWith('ARCHIVE', 'USER', {
        groupId: null,
        metadata: { targetUserId: 'user-1' },
        userId: admin.id
      });
    });
  });

  describe('unarchiveById', () => {
    beforeEach(() => {
      userModel.exists.mockResolvedValue(true);
      userModel.update.mockResolvedValue({});
    });

    it('should throw NotFoundException when the user does not exist or cannot be updated by the caller, rather than a server error', async () => {
      userModel.exists.mockResolvedValue(false);
      await expect(usersService.unarchiveById('user-1', admin)).rejects.toThrow(NotFoundException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should refuse an administrator unarchiving their own account', async () => {
      await expect(usersService.unarchiveById(admin.id, admin)).rejects.toThrow(ForbiddenException);
    });

    it('should clear archivedAt to restore the account', async () => {
      await usersService.unarchiveById('user-1', admin);
      expect(userModel.update.mock.lastCall?.[0].data).toMatchObject({ archivedAt: null });
      expect(userModel.update.mock.lastCall?.[0].where).toMatchObject({ id: 'user-1' });
    });

    it('should record the restore as an unarchive, so the Unarchive filter finds it', async () => {
      await usersService.unarchiveById('user-1', admin);
      expect(auditLogger.log).toHaveBeenCalledWith('UNARCHIVE', 'USER', {
        groupId: null,
        metadata: { targetUserId: 'user-1' },
        userId: admin.id
      });
    });
  });

  describe('updatePermissions', () => {
    const storedUser = { basePermissionLevel: 'STANDARD', groupIds: ['group-1'], id: 'user-1' };

    beforeEach(() => {
      userModel.findFirst.mockResolvedValue(storedUser);
      userModel.update.mockResolvedValue(storedUser);
    });

    describe('custom grants', () => {
      it('should write a grant confined to a group the user belongs to', async () => {
        const permissions: Permissions = [{ action: 'read', groupId: 'group-1', subject: 'Subject' }];
        await usersService.updatePermissions('user-1', { kind: 'custom', permissions }, admin);
        expect(userModel.update.mock.lastCall?.[0]).toMatchObject({
          data: { additionalPermissions: permissions },
          where: { id: 'user-1' }
        });
      });

      it('should remove the permission set in the same write, so the user never holds both', async () => {
        await usersService.updatePermissions('user-1', { kind: 'custom', permissions: [] }, admin);
        expect(userModel.update.mock.lastCall?.[0].data.permissionSet).toEqual({ disconnect: true });
      });

      it('should reject a grant confined to a group the user does not belong to, before writing anything', async () => {
        const permissions: Permissions = [{ action: 'read', groupId: 'group-2', subject: 'Subject' }];
        await expect(usersService.updatePermissions('user-1', { kind: 'custom', permissions }, admin)).rejects.toThrow(
          BadRequestException
        );
        expect(userModel.update).not.toHaveBeenCalled();
      });

      it("should accept an unscoped grant whatever the user's groups", async () => {
        const permissions: Permissions = [{ action: 'create', groupId: null, subject: 'Instrument' }];
        await usersService.updatePermissions('user-1', { kind: 'custom', permissions }, admin);
        expect(userModel.update.mock.lastCall?.[0]).toMatchObject({ data: { additionalPermissions: permissions } });
      });
    });

    describe('a permission set', () => {
      const data = { kind: 'permissionSet', permissionSetId: 'set-1' } as const;

      it('should link the set and empty the custom grants in the same write, so the user never holds both', async () => {
        await usersService.updatePermissions('user-1', data, admin);
        expect(userModel.update.mock.lastCall?.[0]).toMatchObject({
          data: { additionalPermissions: [], permissionSet: { connect: { id: 'set-1' } } },
          where: { id: 'user-1' }
        });
      });

      it('should look up the set with the caller ability', async () => {
        await usersService.updatePermissions('user-1', data, admin);
        expect(permissionSetsService.findById).toHaveBeenCalledWith('set-1', { ability: admin.ability });
      });

      it('should propagate a set lookup that finds nothing, before writing anything', async () => {
        permissionSetsService.findById.mockRejectedValue(new NotFoundException());
        await expect(usersService.updatePermissions('user-1', data, admin)).rejects.toThrow(NotFoundException);
        expect(userModel.update).not.toHaveBeenCalled();
      });

      it('should refuse a set for an administrator, who already holds every permission', async () => {
        userModel.findFirst.mockResolvedValue({ basePermissionLevel: 'ADMIN', groupIds: [], id: 'user-1' });
        await expect(usersService.updatePermissions('user-1', data, admin)).rejects.toThrow(BadRequestException);
        expect(userModel.update).not.toHaveBeenCalled();
      });
    });

    it('should throw when the user cannot be found, rather than creating one', async () => {
      userModel.findFirst.mockResolvedValue(null);
      await expect(
        usersService.updatePermissions('user-1', { kind: 'custom', permissions: [] }, admin)
      ).rejects.toThrow(NotFoundException);
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it.each<$UpdateUserPermissionsData>([
      { kind: 'custom', permissions: [] },
      { kind: 'permissionSet', permissionSetId: 'set-1' }
    ])('should scope a $kind write to the caller ability', async (data) => {
      const ability = createAppAbility([
        { action: 'manage', conditions: { groupIds: { hasSome: ['group-1'] } }, subject: 'User' }
      ]);
      await usersService.updatePermissions('user-1', data, { ...admin, ability });
      expect(userModel.update.mock.lastCall?.[0]).toMatchObject({
        where: { AND: [accessibleQuery(ability, 'update', 'User')], id: 'user-1' }
      });
    });

    it('should record the permission fields the write changed, naming the user it changed', async () => {
      userModel.update.mockResolvedValue({
        additionalPermissions: [],
        basePermissionLevel: 'STANDARD',
        groupIds: ['group-1'],
        id: 'user-1',
        permissionSetId: 'set-1'
      });
      await usersService.updatePermissions('user-1', { kind: 'permissionSet', permissionSetId: 'set-1' }, admin);
      expect(auditLogger.logUpdate).toHaveBeenCalledWith('USER', ['additionalPermissions', 'permissionSetId'], {
        groupId: null,
        metadata: { targetUserId: 'user-1' },
        userId: admin.id
      });
    });

    it('should record no permission write that the service refused', async () => {
      const permissions: Permissions = [{ action: 'read', groupId: 'group-2', subject: 'Subject' }];
      await expect(usersService.updatePermissions('user-1', { kind: 'custom', permissions }, admin)).rejects.toThrow(
        BadRequestException
      );
      expect(auditLogger.logUpdate).not.toHaveBeenCalled();
    });
  });

  describe('updateSelfById', () => {
    const currentUser = { id: 'user-1', username: 'jane.doe' } as any;

    beforeEach(() => {
      userModel.findFirst.mockResolvedValue({ groupIds: [], hashedPassword: 'hashed-current', id: 'user-1' });
      userModel.update.mockResolvedValue({ groupIds: [], id: 'user-1' });
      cryptoService.comparePassword.mockResolvedValue(false);
    });

    it('should clear mustResetPassword when the user sets a password, which is what lifts the lock', async () => {
      await usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser);
      expect(userModel.update.mock.lastCall?.[0]).toMatchObject({ data: { mustResetPassword: false } });
    });

    it('should leave mustResetPassword untouched when no password is set, so editing a profile cannot lift it', async () => {
      await usersService.updateSelfById('user-1', { firstName: 'Janet' }, currentUser);
      expect(userModel.update.mock.lastCall?.[0].data.mustResetPassword).toBeUndefined();
    });

    it('should start a new token generation when the user sets a new password, ending renewal of the token that set it too', async () => {
      await usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser);
      expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).toEqual(
        expect.stringMatching(/^[0-9a-f-]{36}$/)
      );
    });

    it('should keep the token generation when no password is set, so editing a profile does not end the sign-in', async () => {
      await usersService.updateSelfById('user-1', { firstName: 'Janet' }, currentUser);
      expect(userModel.update.mock.lastCall?.[0].data.tokenGenerationId).toBeUndefined();
    });

    it("should refuse to update another user's account through the self-update route", async () => {
      await expect(usersService.updateSelfById('user-2', { firstName: 'Janet' }, currentUser)).rejects.toThrow(
        ForbiddenException
      );
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should read the account it compares against by id alone, since a group manager in no group cannot read themselves', async () => {
      const ability = createAppAbility([
        { action: 'read', conditions: { groupIds: { hasSome: [] } }, subject: 'User' }
      ]);
      await usersService.updateSelfById('user-1', { firstName: 'Janet' }, { ...currentUser, ability });
      expect(userModel.findFirst.mock.calls[0]?.[0]?.where).toStrictEqual({ AND: [{}], id: 'user-1' });
    });

    it('should read the row it compares after the breach check, so the entry names only this write', async () => {
      await usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser);
      expect(pwnedPassword).toHaveBeenCalledBefore(userModel.findFirst);
    });

    it('should record the fields the user changed on their own account, never their values', async () => {
      userModel.findFirst.mockResolvedValue({ firstName: 'Jane', groupIds: [], id: 'user-1', mustResetPassword: true });
      userModel.update.mockResolvedValue({ firstName: 'Janet', groupIds: [], id: 'user-1', mustResetPassword: false });
      await usersService.updateSelfById('user-1', { firstName: 'Janet', password: 'jf8&Kd0!mZq2wLx' }, currentUser);
      expect(auditLogger.logUpdate).toHaveBeenCalledWith('USER', ['firstName', 'mustResetPassword', 'password'], {
        groupId: null,
        metadata: { targetUserId: 'user-1' },
        userId: 'user-1'
      });
    });

    it('should throw when the account disappears before its current password can be compared', async () => {
      userModel.findFirst.mockResolvedValueOnce(null);
      await expect(usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser)).rejects.toThrow(
        NotFoundException
      );
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should reject the password already on the account, so a forced reset cannot be satisfied by it', async () => {
      cryptoService.comparePassword.mockResolvedValue(true);
      await expect(
        usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser)
      ).rejects.toMatchObject({ response: { code: 'PASSWORD_MATCHES_CURRENT' } });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('should write nothing for a refused change, not even a re-hash of the current password it proved', async () => {
      cryptoService.comparePassword.mockResolvedValue(true);
      cryptoService.needsRehash.mockReturnValue(true);
      await expect(usersService.updateSelfById('user-1', { password: 'jf8&Kd0!mZq2wLx' }, currentUser)).rejects.toThrow(
        BadRequestException
      );
      expect(userModel.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('verifyAndRehashPassword', () => {
    const user = { hashedPassword: 'unpeppered-hash', id: 'user-1' };

    beforeEach(() => {
      cryptoService.comparePassword.mockResolvedValue(true);
      cryptoService.needsRehash.mockReturnValue(true);
    });

    it('should verify the password against the hash read with the user', async () => {
      await expect(usersService.verifyAndRehashPassword(user, 'secret')).resolves.toBe(true);
      expect(cryptoService.comparePassword).toHaveBeenCalledExactlyOnceWith('secret', 'unpeppered-hash');
    });

    it('should store a peppered hash of a proven password whose hash was written without the pepper', async () => {
      await usersService.verifyAndRehashPassword(user, 'secret');
      expect(cryptoService.hashPassword).toHaveBeenCalledExactlyOnceWith('secret');
      expect(userModel.updateMany.mock.lastCall?.[0].data.hashedPassword).toBe('hashed-password');
    });

    it('should write the hash alone, so moving to the pepper ends no session and lifts no forced reset', async () => {
      await usersService.verifyAndRehashPassword(user, 'secret');
      expect(userModel.updateMany.mock.lastCall?.[0].data).toStrictEqual({ hashedPassword: 'hashed-password' });
    });

    it('should replace the hash only while the row still holds it, so a password changed meanwhile is not put back', async () => {
      await usersService.verifyAndRehashPassword(user, 'secret');
      expect(userModel.updateMany.mock.lastCall?.[0].where).toStrictEqual({
        hashedPassword: 'unpeppered-hash',
        id: 'user-1'
      });
    });

    it('should record no audit entry, since the password does not change', async () => {
      await usersService.verifyAndRehashPassword(user, 'secret');
      expect(auditLogger.log).not.toHaveBeenCalled();
      expect(auditLogger.logUpdate).not.toHaveBeenCalled();
    });

    it('should apply no password policy, since the password does not change', async () => {
      await usersService.verifyAndRehashPassword(user, 'secret');
      expect(estimatePasswordStrength).not.toHaveBeenCalled();
      expect(pwnedPassword).not.toHaveBeenCalled();
    });

    it('should leave a hash that needs no re-hash as it is', async () => {
      cryptoService.needsRehash.mockReturnValue(false);
      await expect(usersService.verifyAndRehashPassword(user, 'secret')).resolves.toBe(true);
      expect(cryptoService.hashPassword).not.toHaveBeenCalled();
      expect(userModel.updateMany).not.toHaveBeenCalled();
    });

    it('should refuse a wrong password without replacing the hash, whatever its format', async () => {
      cryptoService.comparePassword.mockResolvedValue(false);
      await expect(usersService.verifyAndRehashPassword(user, 'guess')).resolves.toBe(false);
      expect(cryptoService.hashPassword).not.toHaveBeenCalled();
      expect(userModel.updateMany).not.toHaveBeenCalled();
    });

    it('should let a peppered hash with no pepper set fail loudly, rather than read as a wrong password', async () => {
      const failure = new Error('Cannot verify a peppered password hash: no pepper is configured.');
      cryptoService.comparePassword.mockRejectedValue(failure);
      await expect(usersService.verifyAndRehashPassword(user, 'secret')).rejects.toBe(failure);
      expect(userModel.updateMany).not.toHaveBeenCalled();
    });

    describe('when no user has the username', () => {
      it('should verify against a hash from hashPassword, so the refusal costs what a wrong password does', async () => {
        await usersService.verifyAndRehashPassword(null, 'guess');
        expect(cryptoService.comparePassword).toHaveBeenCalledExactlyOnceWith('guess', 'hashed-password');
      });

      it('should make that hash only once, so each later refusal costs one derivation and not two', async () => {
        await usersService.verifyAndRehashPassword(null, 'guess');
        await usersService.verifyAndRehashPassword(null, 'guess');
        expect(cryptoService.hashPassword).toHaveBeenCalledOnce();
      });

      it('should refuse even a password that matches, since there is no user to sign in', async () => {
        await expect(usersService.verifyAndRehashPassword(null, 'guess')).resolves.toBe(false);
        expect(userModel.updateMany).not.toHaveBeenCalled();
      });
    });
  });
});
