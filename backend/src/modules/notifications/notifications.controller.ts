import { ApiParam, ApiTags } from '@nestjs/swagger';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import { boolean, object, uuid } from '../../documentation/schemas';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/strategy/jwt.strategy';
import { JwtGuard } from '../../libs/guard';
import { GetUser } from '../../libs/decorators';
import { RegisterPushDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@DocumentBearerAuth()
@Controller('api/v1/notifications')
@UseGuards(JwtGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('config')
  @DocumentEndpoint(
    'Get push availability',
    200,
    object({ pushConfigured: boolean }),
  )
  config() {
    return { pushConfigured: this.notifications.configured };
  }

  @Put('subscription')
  @DocumentEndpoint(
    'Register a push subscription for this active browser session',
    200,
    object({ registered: { ...boolean, example: true } }),
    [400],
  )
  async register(
    @GetUser() user: AuthenticatedUser,
    @Body() body: RegisterPushDto,
  ) {
    await this.notifications.register(user.id, user.sessionId, body);
    return { registered: true };
  }

  @Delete('subscription/:installationId')
  @DocumentEndpoint(
    'Unregister a push subscription for this browser session or its previous unbound registration',
    200,
    object({ registered: { ...boolean, example: false } }),
    [400],
  )
  @ApiParam({ name: 'installationId', schema: uuid })
  async unregister(
    @GetUser() user: AuthenticatedUser,
    @Param('installationId', new ParseUUIDPipe({ version: '4' }))
    installationId: string,
  ) {
    await this.notifications.unregister(
      user.id,
      user.sessionId,
      installationId,
    );
    return { registered: false };
  }
}
