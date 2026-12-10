import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { routesV1 } from '../../../config/app.routes';
import { DocumentEndpoint } from '../../../documentation/http';
import { envelope, object, ref, uuid } from '../../../documentation/schemas';
import { BrowserSessionRequest, writeRefreshCookie } from '../session-cookie';
import { CompletePhonePasswordDto, PhonePasswordDto, RequestOtpDto, VerifyOtpDto } from './otp.dto';
import { OtpService } from './otp.service';
import { clearPasswordGrant, readPasswordGrant, writePasswordGrant } from './password-grant-cookie';
import { PhonePasswordService } from './phone-password.service';

const timestamp = { type: 'string', format: 'date-time' } as const;

@ApiTags('Auth')
@Controller(routesV1.version)
export class OtpController {
  constructor(
    private readonly service: OtpService,
    private readonly passwords: PhonePasswordService,
  ) {}

  @Post(routesV1.auth.requestOtp)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @DocumentEndpoint('Start mobile sign-in or request a recovery code', 200, envelope({
    oneOf: [
      object({ step: { type: 'string', enum: ['password'] } }),
      object({ step: { type: 'string', enum: ['otp'] }, challengeId: uuid, expiresAt: timestamp }),
    ],
  }, 200), [400, 403, 503], { noStore: true })
  async request(@Body() body: RequestOtpDto) {
    return {
      statusCode: 200,
      message: 'Phone authentication started.',
      data: await this.service.request(body.mobileNumber, body.intent),
    };
  }

  @Post(routesV1.auth.verifyOtp)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @DocumentEndpoint('Exchange a valid code for a one-time password grant', 200,
    envelope(object({ grantId: uuid, expiresAt: timestamp }), 200), [400, 401, 403, 503],
    { noStore: true, setsCookie: true })
  async verify(@Body() body: VerifyOtpDto, @Res({ passthrough: true }) res: Response) {
    const { secret, ...grant } = await this.service.verify(body);
    writePasswordGrant(res, secret, grant.expiresAt);
    return { statusCode: 200, message: 'Phone verified.', data: grant };
  }

  @Post(routesV1.auth.phonePasswordLogin)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @DocumentEndpoint('Sign in with mobile number and password', 200, envelope(ref('Tokens'), 200),
    [400, 401, 403], { noStore: true, setsCookie: true })
  async login(
    @Body() body: PhonePasswordDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.passwords.signIn(body, userAgent);
    return { statusCode: 200, message: 'Signed in successfully.', data: writeRefreshCookie(res, session) };
  }

  @Post(routesV1.auth.phonePasswordComplete)
  @HttpCode(200)
  @BrowserSessionRequest()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @DocumentEndpoint('Set or reset a password using a verified phone grant and sign in', 200,
    envelope(ref('Tokens'), 200), [400, 401, 403], { noStore: true, setsCookie: true })
  async complete(
    @Body() body: CompletePhonePasswordDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('cookie') cookie?: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const session = await this.passwords.complete(body, readPasswordGrant(cookie), userAgent);
    clearPasswordGrant(res);
    return { statusCode: 200, message: 'Password saved.', data: writeRefreshCookie(res, session) };
  }
}
