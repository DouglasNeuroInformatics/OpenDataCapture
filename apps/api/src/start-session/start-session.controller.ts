import { ApiOperation, CurrentUser } from '@douglasneuroinformatics/libnest';
import type { RequestUser } from '@douglasneuroinformatics/libnest';
import { Body, Controller, Post } from '@nestjs/common';
import { $StartSessionData } from '@opendatacapture/schemas/session';
import type { Session } from '@prisma/client';

import { RouteAccess } from '@/core/decorators/route-access.decorator';

import { StartSessionService } from './start-session.service';

@Controller('sessions')
export class StartSessionController {
  constructor(private readonly startSessionService: StartSessionService) {}

  @ApiOperation({
    description:
      "Create a session. When the session's group requires a session instrument, the answers to it are created as a record of the session in the same request, or neither is created. The first and last name of a new subject are saved only while the subject identification settings say so, and are otherwise ignored. A subject id derived from the custom identifying fields needs the revision of the definition it was derived from, and is refused if the definition has changed since.",
    summary: 'Create Session'
  })
  @Post()
  @RouteAccess({ action: 'create', subject: 'Session' })
  create(@Body() data: $StartSessionData, @CurrentUser() currentUser: RequestUser): Promise<Session> {
    return this.startSessionService.start(data, currentUser);
  }
}
