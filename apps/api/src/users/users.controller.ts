import { ApiOperation, CurrentUser, ParseSchemaPipe, ValidObjectIdPipe } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { Body, Controller, Get, Headers, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { $Language } from '@opendatacapture/schemas/core';
import type { Language } from '@opendatacapture/schemas/core';
import {
  $CreateUserData,
  $SelfUpdateUserData,
  $UpdateUserData,
  $UpdateUserPermissionsData
} from '@opendatacapture/schemas/user';
import type { CreateUserResponse } from '@opendatacapture/schemas/user';

import { AuditLogger } from '@/audit/audit.logger';
import type { AppAbility } from '@/auth/auth.types';
import { ADMIN_ONLY, RouteAccess } from '@/core/decorators/route-access.decorator';
import { OptionalObjectIdPipe } from '@/core/pipes/optional-object-id.pipe';
import { GroupsService } from '@/groups/groups.service';
import { MailService } from '@/mail/mail.service';

import { UsersService } from './users.service';

/**
 * Every route that writes another user's account is admin-only, never gated on the matching `User`
 * action. A user's level, groups, password and permissions decide everything else they can do, so a
 * grant reaching any of these would let its holder make themselves, or an account whose password
 * they chose, an administrator.
 */
@Controller({ path: 'users' })
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auditLogger: AuditLogger,
    private readonly groupsService: GroupsService,
    private readonly mailService: MailService
  ) {}

  @ApiOperation({ summary: 'Archive User' })
  @Patch(':id/archive')
  @RouteAccess(ADMIN_ONLY)
  archiveById(@Param('id', ValidObjectIdPipe) id: string, @CurrentUser() currentUser: RequestUser) {
    return this.usersService.archiveById(id, currentUser);
  }

  @ApiOperation({ summary: 'Get User by Username' })
  @Get('/check-username/:username')
  @RouteAccess({ action: 'read', subject: 'User' })
  checkUsernameExists(@Param('username') username: string, @CurrentUser('ability') ability: AppAbility) {
    return this.usersService.checkUsernameExists(username, { ability });
  }

  @ApiOperation({ summary: 'Create User' })
  @Post()
  @RouteAccess(ADMIN_ONLY)
  async create(
    @Body() user: $CreateUserData,
    @CurrentUser() currentUser: RequestUser,
    @Headers('origin') origin?: string,
    @Query('language', new ParseSchemaPipe({ schema: $Language.optional() })) language?: Language
  ): Promise<CreateUserResponse> {
    const { ability } = currentUser;
    const created = await this.usersService.create(user, { ability });
    // Logged here rather than in the service, which setup and demo seeding also call with no one acting.
    await this.auditLogger.log('CREATE', 'USER', {
      groupId: null,
      metadata: { targetUserId: created.id },
      userId: currentUser.id
    });
    // Attempt to send the welcome email. The result is always returned (even when
    // mail is disabled or the user has no email) so the client can fall back to a
    // copy-pasteable message; the client ignores it entirely when mail is off.
    const welcomeEmail = await this.mailService.sendNewUserEmail({
      email: user.email,
      firstName: user.firstName,
      group: await this.resolveGroupNames(user.groupIds, ability),
      language,
      lastName: user.lastName,
      url: origin ? `${origin}/auth/login` : '',
      username: user.username
    });
    return { ...created, welcomeEmail };
  }

  @ApiOperation({ summary: 'Get All Users' })
  @Get()
  @RouteAccess({ action: 'read', subject: 'User' })
  find(@CurrentUser('ability') ability: AppAbility, @Query('groupId', OptionalObjectIdPipe) groupId?: string) {
    return this.usersService.find({ groupId }, { ability });
  }

  @ApiOperation({ summary: 'Get User' })
  @Get(':id')
  @RouteAccess({ action: 'read', subject: 'User' })
  findById(@Param('id', ValidObjectIdPipe) id: string, @CurrentUser('ability') ability: AppAbility) {
    return this.usersService.findById(id, { ability });
  }

  @ApiOperation({ summary: 'Unarchive User' })
  @Patch(':id/unarchive')
  @RouteAccess(ADMIN_ONLY)
  unarchiveById(@Param('id', ValidObjectIdPipe) id: string, @CurrentUser() currentUser: RequestUser) {
    return this.usersService.unarchiveById(id, currentUser);
  }

  @ApiOperation({ summary: 'Update User' })
  @Patch(':id')
  @RouteAccess(ADMIN_ONLY)
  updateById(
    @Param('id', ValidObjectIdPipe) id: string,
    @Body() update: $UpdateUserData,
    @CurrentUser() currentUser: RequestUser
  ) {
    return this.usersService.updateById(id, update, currentUser);
  }

  @ApiOperation({ summary: 'Replace User Permissions' })
  @Put(':id/permissions')
  @RouteAccess(ADMIN_ONLY)
  updatePermissions(
    @Param('id', ValidObjectIdPipe) id: string,
    @Body() data: $UpdateUserPermissionsData,
    @CurrentUser() currentUser: RequestUser
  ) {
    return this.usersService.updatePermissions(id, data, currentUser);
  }

  @ApiOperation({ summary: 'Self Update User' })
  @Patch('/self-update/:id')
  // This is an exception to our regular API pattern. It is handled in the user service.
  @RouteAccess({ action: 'read', subject: 'User' })
  updateSelfById(
    @Param('id') id: string,
    @Body() update: $SelfUpdateUserData,
    @CurrentUser() currentUser: RequestUser
  ) {
    return this.usersService.updateSelfById(id, update, currentUser);
  }

  /**
   * Resolve accessible group names for the welcome-email `{{group}}` variable. A group the
   * creator cannot read is omitted from the list; every other failure propagates, so a database
   * fault surfaces instead of silently rendering an email with no groups in it.
   */
  private async resolveGroupNames(groupIds: string[], ability: AppAbility): Promise<string> {
    if (!groupIds.length) {
      return '';
    }
    const groups = await Promise.all(
      groupIds.map((id) => {
        return this.groupsService.findById(id, { ability }).catch((err) => {
          if (err instanceof NotFoundException) {
            return null;
          }
          throw err;
        });
      })
    );
    return groups
      .filter((group): group is NonNullable<typeof group> => group !== null)
      .map((group) => group.name)
      .join(', ');
  }
}
