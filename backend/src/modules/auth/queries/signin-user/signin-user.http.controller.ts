import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Headers, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DocumentEndpoint } from '../../../../documentation/http';
import { ref } from '../../../../documentation/schemas';
import { PasswordAuthDisabledGuard } from '../../password-auth.guard';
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
  @UseGuards(PasswordAuthDisabledGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @DocumentEndpoint(
    'Password sign-in is currently unavailable',
    410,
    ref('ErrorResponse'),
    [403],
    { noStore: true },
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
