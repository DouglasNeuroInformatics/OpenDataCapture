import { randomUUID } from 'node:crypto';

import { ConfigService, CryptoService, InjectModel } from '@douglasneuroinformatics/libnest';
import type { Model, RequestUser } from '@douglasneuroinformatics/libnest';
import { estimatePasswordStrength } from '@douglasneuroinformatics/libpasswd';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';
import type { TokenGroup } from '@opendatacapture/schemas/auth';
import {
  $CreateUserData,
  $SelfUpdateUserData,
  $UpdateUserData,
  $UpdateUserPermissionsData
} from '@opendatacapture/schemas/user';
import type { PasswordErrorCode } from '@opendatacapture/schemas/user';
import type { Prisma, User } from '@prisma/client';
import { pwnedPassword } from 'hibp';

import { AuditLogger } from '@/audit/audit.logger';
import { changedRowFields } from '@/audit/audit.utils';
import { accessibleQuery } from '@/auth/ability.utils';
import type { EntityOperationOptions } from '@/core/types';
import { GroupsService } from '@/groups/groups.service';
import { PermissionSetsService } from '@/permission-sets/permission-sets.service';

/** The characters PCRE reads as syntax outside a character class, which is where Prisma puts the value. */
const PCRE_METACHARACTERS = /[$()*+.?[\\^{|]/g;

/**
 * Usernames are matched ignoring case, which the case-sensitive unique index cannot enforce. Prisma's
 * MongoDB connector runs an insensitive `equals` as the regex `^<value>$` without escaping the value, so
 * unescaped, a username such as `.*` would match every user. MongoDB refuses a pattern holding a NUL byte,
 * so that one is written as PCRE's `\x00`, after the backslashes above are added. `RegExp.escape` writes
 * JavaScript's syntax, whose `\u` and `\v` escapes MongoDB's PCRE rejects or reads as a character class.
 */
const matchingUsername = (username: string): Prisma.StringFilter<'User'> => ({
  equals: username.replace(PCRE_METACHARACTERS, '\\$&').replaceAll('\0', '\\x00'),
  mode: 'insensitive'
});

/** Named field by field, so that a field added to a group reaches the token only by being added here too. */
const TOKEN_GROUP_SELECT = {
  id: true,
  name: true,
  settings: true,
  type: true
} satisfies { [K in keyof TokenGroup]: true };

/**
 * What signing a login token reads of its holder, at login and at renewal alike. `archivedAt` decides
 * which groups the token carries, and is left off each one it does carry.
 */
const TOKEN_HOLDER_INCLUDE = {
  groups: { select: { ...TOKEN_GROUP_SELECT, archivedAt: true } },
  permissionSet: true
} satisfies Prisma.UserInclude;

type UserRow = Awaited<ReturnType<UsersService['findById']>>;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  private unknownUserPasswordHash?: Promise<string>;

  constructor(
    @InjectModel('User') private readonly userModel: Model<'User'>,
    private readonly auditLogger: AuditLogger,
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
    private readonly groupsService: GroupsService,
    private readonly permissionSetsService: PermissionSetsService
  ) {}

  async archiveById(id: string, currentUser: RequestUser) {
    if (id === currentUser.id) {
      throw new ForbiddenException('You may not archive your own account');
    }
    const where = { AND: [accessibleQuery(currentUser.ability, 'update', 'User')], id };
    await this.assertExists(where, id);
    const user = await this.userModel.update({
      data: { archivedAt: new Date(), tokenGenerationId: randomUUID() },
      omit: {
        hashedPassword: true
      },
      where
    });
    await this.auditLogger.log('ARCHIVE', 'USER', {
      groupId: null,
      metadata: { targetUserId: id },
      userId: currentUser.id
    });
    return user;
  }

  async checkUsernameExists(username: string, { ability }: EntityOperationOptions = {}): Promise<{ success: boolean }> {
    const user = await this.userModel.findFirst({
      include: { groups: true },
      omit: {
        hashedPassword: true
      },
      where: { AND: [accessibleQuery(ability, 'read', 'User'), { username: matchingUsername(username) }] }
    });
    if (!user) {
      return { success: false };
    }
    return { success: true };
  }

  async count(
    filter: NonNullable<Parameters<Model<'User'>['count']>[0]>['where'] = {},
    { ability }: EntityOperationOptions = {}
  ) {
    return this.userModel.count({
      where: { AND: [accessibleQuery(ability, 'read', 'User'), filter] }
    });
  }

  /** Adds a new user to the database with default permissions, verifying the provided groups and permission set exist */
  async create(
    {
      basePermissionLevel,
      dateOfBirth,
      disabled,
      email,
      firstName,
      groupIds,
      lastName,
      mustResetPassword,
      password,
      permissionSetId,
      phoneNumber,
      sex,
      username
    }: $CreateUserData,
    options?: EntityOperationOptions
  ) {
    if (await this.userModel.exists({ username: matchingUsername(username) })) {
      throw new ConflictException(`User with username '${username}' already exists!`);
    }

    await this.validatePassword(password, username);

    // Check that all group exist and are accessible to the user
    for (const id of groupIds) {
      await this.groupsService.findById(id, options);
    }
    if (permissionSetId !== undefined) {
      await this.permissionSetsService.findById(permissionSetId, options);
    }

    const hashedPassword = await this.cryptoService.hashPassword(password);

    return this.userModel.create({
      data: {
        additionalPermissions: [],
        basePermissionLevel,
        dateOfBirth,
        disabled,
        email,
        firstName,
        groups: {
          connect: groupIds.map((id) => ({ id }))
        },
        hashedPassword,
        lastName,
        mustResetPassword,
        permissionSet: permissionSetId === undefined ? undefined : { connect: { id: permissionSetId } },
        phoneNumber,
        sex,
        username
      },
      omit: {
        hashedPassword: true
      }
    });
  }

  async find({ groupId }: { groupId?: string } = {}, { ability }: EntityOperationOptions = {}) {
    return this.userModel.findMany({
      omit: {
        hashedPassword: true
      },
      where: {
        AND: [accessibleQuery(ability, 'read', 'User'), { groupIds: groupId ? { has: groupId } : undefined }]
      }
    });
  }

  async findById(id: string, { ability }: EntityOperationOptions = {}) {
    const user = await this.userModel.findFirst({
      omit: {
        hashedPassword: true
      },
      where: { AND: [accessibleQuery(ability, 'read', 'User')], id }
    });
    if (!user) {
      throw new NotFoundException(`Failed to find user with ID: ${id}`);
    }
    return user;
  }

  async findByUsername(
    username: string,
    { ability, includeSignInFields }: EntityOperationOptions & { includeSignInFields?: boolean } = {}
  ) {
    const query = {
      include: TOKEN_HOLDER_INCLUDE,
      // Read together, so the token a sign-in issues carries the generation of the password it proved.
      omit: {
        hashedPassword: !includeSignInFields,
        tokenGenerationId: !includeSignInFields
      }
    };
    const readScope = accessibleQuery(ability, 'read', 'User');
    // Users created before usernames ignored case may differ only by case, so the exact spelling
    // wins and keeps each of them reachable.
    const exactMatch = await this.userModel.findFirst({ ...query, where: { AND: [readScope, { username }] } });
    if (exactMatch) {
      return exactMatch;
    }
    const caseInsensitiveMatches = await this.userModel.findMany({
      ...query,
      take: 2,
      where: { AND: [readScope, { username: matchingUsername(username) }] }
    });
    if (caseInsensitiveMatches.length > 1) {
      throw new ConflictException(
        `Username '${username}' matches more than one user when case is ignored, so it must be entered with its exact case`
      );
    }
    const [user] = caseInsensitiveMatches;
    if (!user) {
      throw new NotFoundException(`Failed to find user with username: ${username}`);
    }
    return user;
  }

  /**
   * The user a login token names, with what reissuing that token takes. Unscoped, as login's own
   * lookup is: the id comes off a verified token, and scoping the read by that token's ability loses
   * every user whose rules do not let them read themselves.
   */
  async findTokenHolder(id: string) {
    const user = await this.userModel.findFirst({
      include: TOKEN_HOLDER_INCLUDE,
      omit: {
        tokenGenerationId: false
      },
      where: { id }
    });
    if (!user) {
      throw new NotFoundException(`Failed to find user with ID: ${id}`);
    }
    return user;
  }

  async unarchiveById(id: string, currentUser: RequestUser) {
    if (id === currentUser.id) {
      throw new ForbiddenException('You may not unarchive your own account');
    }
    const where = { AND: [accessibleQuery(currentUser.ability, 'update', 'User')], id };
    await this.assertExists(where, id);
    const user = await this.userModel.update({
      data: { archivedAt: null },
      omit: {
        hashedPassword: true
      },
      where
    });
    await this.auditLogger.log('UNARCHIVE', 'USER', {
      groupId: null,
      metadata: { targetUserId: id },
      userId: currentUser.id
    });
    return user;
  }

  async updateById(id: string, { groupIds, password, ...data }: $UpdateUserData, currentUser: RequestUser) {
    const { ability } = currentUser;
    const isDemotion = data.basePermissionLevel !== undefined && data.basePermissionLevel !== 'ADMIN';
    // Only an administrator reaches this route, so the last one to do this to themselves would leave
    // no account able to reach it again, or any other admin-only route.
    if (id === currentUser.id && (data.disabled || isDemotion)) {
      throw new ForbiddenException('You may not remove your own administrator access');
    }
    const where = { AND: [accessibleQuery(ability, 'update', 'User')], id };
    const user = await this.userModel.findFirst({ omit: { hashedPassword: true }, where });
    if (!user) {
      throw new NotFoundException(`Failed to find user with ID: ${id}`);
    }
    if (
      data.username &&
      (await this.userModel.exists({ id: { not: id }, username: matchingUsername(data.username) }))
    ) {
      throw new ConflictException(`User with username '${data.username}' already exists!`);
    }
    let hashedPassword: string | undefined;
    if (password) {
      await this.validatePassword(password, data.username ?? user.username);
      hashedPassword = await this.cryptoService.hashPassword(password);
    }
    // Read after the breach check, which can take seconds, so the grants written below are not a copy
    // that another admin's change could have overtaken, and the logged diff names only this write.
    const current = await this.findById(id, { ability });
    const updated = await this.userModel.update({
      data: {
        ...data,
        additionalPermissions: groupIds ? this.permissionsWithinGroups(current, groupIds) : undefined,
        groups: {
          set: groupIds?.map((id) => ({ id }))
        },
        hashedPassword,
        // An administrator already holds every permission, so a set they kept would only inflate its
        // holder count. Relation syntax because `groups` above is one, and Prisma will not mix the two.
        permissionSet: data.basePermissionLevel === 'ADMIN' ? { disconnect: true } : undefined,
        // Each of these ends what the holder's last password entry proved. Without a new generation,
        // a token issued before a disabled account is enabled again would go on being renewed.
        tokenGenerationId: password || data.disabled || data.mustResetPassword ? randomUUID() : undefined
      },
      omit: {
        hashedPassword: true
      },
      where
    });
    await this.logUserUpdate(current, updated, { password, userId: currentUser.id });
    return updated;
  }

  /**
   * Replaces where the user's permissions beyond their base level come from: a permission set, or
   * custom grants. Each write empties the other, which is what keeps a user from holding both. A
   * custom grant confined to a group is accepted only when the user belongs to that group, so what
   * the web client offers and what this accepts are one rule.
   */
  async updatePermissions(id: string, data: $UpdateUserPermissionsData, currentUser: RequestUser) {
    const { ability } = currentUser;
    const current = await this.findById(id, { ability });
    let update: Prisma.UserUpdateInput;
    if (data.kind === 'permissionSet') {
      if (current.basePermissionLevel === 'ADMIN') {
        throw new BadRequestException('Administrators hold every permission, so they cannot hold a permission set');
      }
      await this.permissionSetsService.findById(data.permissionSetId, { ability });
      update = { additionalPermissions: [], permissionSet: { connect: { id: data.permissionSetId } } };
    } else {
      const foreignGroupIds = data.permissions
        .map(({ groupId }) => groupId)
        .filter((groupId): groupId is string => groupId !== null && !current.groupIds.includes(groupId));
      if (foreignGroupIds.length) {
        throw new BadRequestException(
          `Permissions may only be scoped to a group the user belongs to: ${foreignGroupIds.join(', ')}`
        );
      }
      update = { additionalPermissions: data.permissions, permissionSet: { disconnect: true } };
    }
    const user = await this.userModel.update({
      data: update,
      omit: {
        hashedPassword: true
      },
      where: { AND: [accessibleQuery(ability, 'update', 'User')], id }
    });
    await this.logUserUpdate(current, user, { userId: currentUser.id });
    return user;
  }

  async updateSelfById(id: string, { password, ...data }: $SelfUpdateUserData, currentUser: RequestUser) {
    if (id !== currentUser.id) {
      throw new ForbiddenException();
    }

    const { dateOfBirth, email, firstName, lastName, phoneNumber, sex } = data;

    let hashedPassword: string | undefined;
    if (password) {
      await this.validatePassword(password, currentUser.username);
      await this.validatePasswordIsNew(id, password);
      hashedPassword = await this.cryptoService.hashPassword(password);
    }

    // Unscoped, like the write below, because the id is the caller's own: a group manager in no
    // group holds no rule that lets them read themselves. Read after the breach check, so the logged
    // diff starts from the row as it stands just before the write.
    const current = await this.findById(id);

    const user = await this.userModel.update({
      data: {
        dateOfBirth,
        email,
        firstName,
        hashedPassword,
        lastName,
        // Choosing one's own password is the only thing that lifts a forced reset, so this is keyed
        // on the password having changed rather than on anything the caller asked for.
        mustResetPassword: password ? false : undefined,
        phoneNumber,
        sex,
        tokenGenerationId: password ? randomUUID() : undefined
      },
      omit: {
        hashedPassword: true
      },
      where: { id }
    });
    await this.logUserUpdate(current, user, { password, userId: currentUser.id });
    return user;
  }

  /**
   * A re-hash changes how the password is stored, not the password, so it is not a password change:
   * it starts no new token generation, leaves a forced reset in place, skips the password policy and
   * writes no audit entry.
   *
   * `null` stands for a username no user has. It is verified against the hash of a random password, so
   * that refusing it costs the key derivation a wrong password does.
   */
  async verifyAndRehashPassword(user: null | Pick<User, 'hashedPassword' | 'id'>, password: string) {
    const hashedPassword = user
      ? user.hashedPassword
      : await (this.unknownUserPasswordHash ??= this.cryptoService.hashPassword(randomUUID()));
    const isCorrectPassword = await this.cryptoService.comparePassword(password, hashedPassword);
    if (!user || !isCorrectPassword) {
      return false;
    }
    if (this.cryptoService.needsRehash(hashedPassword)) {
      await this.userModel.updateMany({
        data: { hashedPassword: await this.cryptoService.hashPassword(password) },
        // Only while the row still holds the hash just verified, so a password changed since it was
        // read is not put back to this one.
        where: { hashedPassword, id: user.id }
      });
    }
    return true;
  }

  /** Refuse with a 404, rather than let the write that follows fail with Prisma's P2025, which is a 500. */
  private async assertExists(where: Prisma.UserWhereInput, id: string): Promise<void> {
    if (!(await this.userModel.exists(where))) {
      throw new NotFoundException(`Failed to find user with ID: ${id}`);
    }
  }

  /**
   * The password is stored only as a hash, which neither row carries, so a new one is named apart
   * from what the two rows show. A flag no write has set reads back as null, which the app treats as
   * false and the forms resubmit as false, so the two are compared as one.
   */
  private async logUserUpdate(
    before: UserRow,
    after: UserRow,
    { password, userId }: { password?: string; userId: string }
  ): Promise<void> {
    const withUnsetFlagsFalse = (row: UserRow) => ({
      ...row,
      disabled: row.disabled ?? false,
      mustResetPassword: row.mustResetPassword ?? false
    });
    const fields = changedRowFields(withUnsetFlagsFalse(before), withUnsetFlagsFalse(after), ['groupIds']);
    await this.auditLogger.logUpdate('USER', password ? [...fields, 'password'] : fields, {
      groupId: null,
      metadata: { targetUserId: after.id },
      userId
    });
  }

  /**
   * Build a `BadRequestException` whose response body carries a machine-readable `code`
   * (in addition to a fallback English `message`) so the web client can localize it.
   */
  private passwordError(code: PasswordErrorCode, message: string): BadRequestException {
    return new BadRequestException({ code, error: 'Bad Request', message, statusCode: 400 });
  }

  /**
   * The user's stored grants minus those confined to a group outside `groupIds`. A grant scoped to a
   * group the user is leaving would otherwise keep reading that group's rows.
   */
  private permissionsWithinGroups({ additionalPermissions }: UserRow, groupIds: string[]) {
    return additionalPermissions.filter(({ groupId }) => groupId === null || groupIds.includes(groupId));
  }

  /**
   * Enforce the password policy whenever a password is set or changed. Throws a
   * `BadRequestException` if the password is too weak, matches the username, or has
   * appeared in a known data breach. The breach check fails open: if the Have I Been
   * Pwned API is unreachable (e.g. an air-gapped deployment), the password is allowed.
   * `PASSWORD_BREACH_CHECK_ENABLED=false` skips the check, so nothing waits on that server.
   */
  private async validatePassword(password: string, username: string): Promise<void> {
    if (!estimatePasswordStrength(password).success) {
      throw this.passwordError('INSUFFICIENT_PASSWORD_STRENGTH', 'Insufficient password strength');
    }
    if (password.toLowerCase() === username.toLowerCase()) {
      throw this.passwordError('PASSWORD_MATCHES_USERNAME', 'Password must not be the same as the username');
    }
    if (!this.configService.get('PASSWORD_BREACH_CHECK_ENABLED')) {
      return;
    }
    let breachCount: number;
    try {
      breachCount = await pwnedPassword(password);
    } catch (err) {
      this.logger.warn('Failed to check password against the Have I Been Pwned API, allowing password', err);
      return;
    }
    if (breachCount > 0) {
      throw this.passwordError(
        'PASSWORD_IN_DATA_BREACH',
        'Password has appeared in a known data breach and cannot be used'
      );
    }
  }

  /**
   * Reject a password the account already has. Without this a user could satisfy a forced reset by
   * re-entering the very password it exists to replace, leaving it known to whoever issued it.
   */
  private async validatePasswordIsNew(id: string, password: string): Promise<void> {
    const user = await this.userModel.findFirst({ omit: { hashedPassword: false }, where: { id } });
    if (!user) {
      throw new NotFoundException(`Failed to find user with ID: ${id}`);
    }
    if (await this.cryptoService.comparePassword(password, user.hashedPassword)) {
      throw this.passwordError('PASSWORD_MATCHES_CURRENT', 'Password must not be the same as the current password');
    }
  }
}
