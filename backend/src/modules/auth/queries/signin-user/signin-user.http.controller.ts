import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DocumentEndpoint } from '../../../../documentation/http';
import { envelope, ref } from '../../../../documentation/schemas';
import { routesV1 } from '../../../../config/app.routes';
import {
  BrowserSessionRequest,
  writeRefreshCookie,
} from '../../session-cookie';
import { SignInRequestDto } from './signin-user.request.dto';
import { SignInUserService } from './signin-user.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class SignInUserHttpController {
  constructor(private readonly service: SignInUserService) {}

  @HttpCode(200)
  @Post(routesV1.auth.signin)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @DocumentEndpoint(
    'Sign in and start a browser session for an enabled account',
    200,
    envelope(ref('Tokens'), 200),
    [400, 401, 403],
    { noStore: true, setsCookie: true },
  )
  async signin(
    @Body() body: SignInRequestDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.service.execute(body, userAgent);
    const credentials = writeRefreshCookie(res, session);
    return {
      statusCode: 200,
      message: 'user login successfully',
      data: credentials,
    };
  }
}
