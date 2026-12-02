import { OperationalLogs } from '../../libs/operational-logs/operational-logs.service';
import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { routesV1 } from '../../config/app.routes';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import { array, ref, uuid } from '../../documentation/schemas';
import { ChatGateway } from '../../gateway/chat/gateway';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { GetUser } from '../../libs/decorators';
import { JwtGuard } from '../../libs/guard';
import type { AuthenticatedUser } from './strategy/jwt.strategy';

@ApiTags('Auth')
@DocumentBearerAuth()
@UseGuards(JwtGuard)
@Controller(routesV1.version)
export class SessionsHttpController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly logs: OperationalLogs,
  ) {}

  @Get(routesV1.auth.sessions)
  @DocumentEndpoint(
    'List active sessions for the authenticated account',
    200,
    array(ref('DeviceSession')),
    [],
    { noStore: true },
  )
  async list(@GetUser() user: AuthenticatedUser) {
    const sessions = await this.prisma.authSession.findMany({
      where: { userId: user.id, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        deviceName: true,
        lastActiveAt: true,
        expiresAt: true,
      },
      orderBy: [
        { lastActiveAt: { sort: 'desc', nulls: 'last' } },
        { expiresAt: 'desc' },
        { id: 'asc' },
      ],
    });
    return sessions.map((session) => ({
      ...session,
      current: session.id === user.sessionId,
    }));
  }

  @Delete(routesV1.auth.session)
  @HttpCode(204)
  @DocumentEndpoint(
    'Sign out another active session for the authenticated account',
    204,
    undefined,
    [400, 403, 404],
    { noStore: true },
  )
  @ApiParam({ name: 'id', schema: uuid })
  async revoke(
    @GetUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    if (id === user.sessionId)
      throw new ForbiddenException('Use Logout to sign out this device.');
    const deleted = await this.prisma.authSession.deleteMany({
      where: { id, userId: user.id, expiresAt: { gt: new Date() } },
    });
    if (!deleted.count) throw new NotFoundException('Session unavailable.');
    this.logs.record('info', 'auth.session_revoked', 'auth', { actorId: user.id });
    this.gateway.sessionRevoked(id);
  }
}
