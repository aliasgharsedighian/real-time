import { ApiTags } from '@nestjs/swagger';
import { Controller, Headers, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { routesV1 } from '../../config/app.routes';
import { DocumentEndpoint } from '../../documentation/http';
import { ref } from '../../documentation/schemas';
import {
  BrowserSessionRequest,
  DocumentRefreshCookie,
  readRefreshCookie,
  writeRefreshCookie,
} from './session-cookie';
import { AuthTokenService } from './token.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class AuthRefreshController {
  constructor(private readonly tokens: AuthTokenService) {}

  @HttpCode(200)
  @Post(routesV1.auth.refreshToken)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @DocumentEndpoint(
    'Rotate the refresh cookie and issue an access token for an enabled account',
    200,
    ref('Tokens'),
    [401, 403],
    { noStore: true, setsCookie: true },
  )
  @DocumentRefreshCookie()
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-session-id') sessionId?: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.tokens.rotate(
      readRefreshCookie(req),
      sessionId,
      userAgent,
    );
    return writeRefreshCookie(res, session);
  }
}
