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
import { SignUpRequestDto } from './create-user.request.dto';
import { CreateUserService } from './create-user.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class CreateUserHttpController {
  constructor(private readonly service: CreateUserService) {}

  @HttpCode(201)
  @Post(routesV1.auth.signup)
  @BrowserSessionRequest()
  @UseGuards(PasswordAuthDisabledGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @DocumentEndpoint(
    'Password sign-up is currently unavailable',
    410,
    ref('ErrorResponse'),
    [403],
    { noStore: true },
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
