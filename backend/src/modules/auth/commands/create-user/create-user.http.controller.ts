import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DocumentEndpoint } from '../../../../documentation/http';
import { envelope, object, ref } from '../../../../documentation/schemas';
import { routesV1 } from '../../../../config/app.routes';
import {
  BrowserSessionRequest,
  writeRefreshCookie,
} from '../../session-cookie';
import { SignUpRequestDto } from './create-user.request.dto';
import { CreateUserService } from './create-user.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class CreateUserHttpController {
  constructor(private readonly service: CreateUserService) {}

  @HttpCode(201)
  @Post(routesV1.auth.signup)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @DocumentEndpoint(
    'Create a regular account and start a browser session',
    201,
    envelope(object({ token: ref('Tokens') }), 201),
    [400, 409, 403],
    { noStore: true, setsCookie: true },
  )
  async signup(
    @Body() body: SignUpRequestDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.service.execute(body, userAgent);
    const credentials = writeRefreshCookie(res, session);
    return {
      statusCode: 201,
      message: 'created user successfully',
      data: { token: credentials },
    };
  }
}
