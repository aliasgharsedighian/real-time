import { ApiTags } from '@nestjs/swagger';
import { Controller, Headers, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { routesV1 } from '../../../../config/app.routes';
import { DocumentEndpoint } from '../../../../documentation/http';
import { integer, object, text } from '../../../../documentation/schemas';
import { ChatGateway } from '../../../../gateway/chat/gateway';
import {
  BrowserSessionRequest,
  DocumentRefreshCookie,
  clearRefreshCookie,
  readRefreshCookie,
} from '../../session-cookie';
import { AuthTokenService } from '../../token.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class LogoutUserHttpController {
  constructor(
    private readonly tokens: AuthTokenService,
    private readonly gateway: ChatGateway,
  ) {}

  @HttpCode(200)
  @Post(routesV1.auth.logout)
  @BrowserSessionRequest()
  @DocumentEndpoint(
    'Revoke the browser session and disconnect its sockets',
    200,
    object({ statusCode: { ...integer, example: 200 }, message: text }),
    [401, 403],
    { noStore: true, setsCookie: true },
  )
  @DocumentRefreshCookie()
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-session-id') sessionId?: string,
  ) {
    const revoked = await this.tokens.revoke(readRefreshCookie(req), sessionId);
    if (revoked) this.gateway.sessionRevoked(revoked);
    clearRefreshCookie(res);
    return { statusCode: 200, message: 'user logout successfully' };
  }
}
