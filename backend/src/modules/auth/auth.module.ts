import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ChatModule } from '../../gateway/chat/chat.module';
import { CreateUserHttpController } from './commands/create-user/create-user.http.controller';
import { CreateUserService } from './commands/create-user/create-user.service';
import { SignInUserHttpController } from './queries/signin-user/signin-user.http.controller';
import { SignInUserService } from './queries/signin-user/signin-user.service';
import { LogoutUserHttpController } from './queries/logout-user/logout-user.http.controller';
import { PhonePasswordService } from './application/phone-password.service';
import { OtpService } from './application/otp.service';
import { OtpController } from './application/otp.controller';
import { AuthRefreshController } from './refresh-token.http.controller';
import { AuthTokenService } from './token.service';
import { JwtStrategy } from './strategy';
import { SessionsHttpController } from './sessions.http.controller';

@Module({
  imports: [JwtModule.register({}), ChatModule],
  controllers: [
    CreateUserHttpController,
    SignInUserHttpController,
    LogoutUserHttpController,
    OtpController,
    AuthRefreshController,
    SessionsHttpController,
  ],
  providers: [
    AuthTokenService,
    OtpService,
    PhonePasswordService,
    CreateUserService,
    SignInUserService,
    JwtStrategy,
  ],
  exports: [AuthTokenService, OtpService],
})
export class AuthModule {}
