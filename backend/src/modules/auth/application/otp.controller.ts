import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { routesV1 } from '../../../config/app.routes';
import { DocumentEndpoint } from '../../../documentation/http';
import { envelope, object, ref, uuid } from '../../../documentation/schemas';
import { BrowserSessionRequest, writeRefreshCookie } from '../session-cookie';
import { RequestOtpDto, VerifyOtpDto } from './otp.dto';
import { OtpService } from './otp.service';

@ApiTags('Auth')
@Controller(routesV1.version)
export class OtpController {
  constructor(private readonly service: OtpService) {}

  @Post(routesV1.auth.requestOtp)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @DocumentEndpoint('Queue a phone sign-in code for manual delivery', 200, envelope(object({
    challengeId: uuid,
    expiresAt: { type: 'string', format: 'date-time' },
  }), 200), [400, 403, 503], { noStore: true })
  async request(@Body() body: RequestOtpDto) {
    return {
      statusCode: 200,
      message: 'Verification code requested.',
      data: await this.service.request(body.mobileNumber),
    };
  }

  @Post(routesV1.auth.verifyOtp)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @DocumentEndpoint('Verify a phone sign-in code and start a browser session', 200,
    envelope(ref('Tokens'), 200), [400, 401, 403, 503], { noStore: true, setsCookie: true })
  async verify(
    @Body() body: VerifyOtpDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.service.verify(body, userAgent);
    return {
      statusCode: 200,
      message: 'Signed in successfully.',
      data: writeRefreshCookie(res, session),
    };
  }
}
