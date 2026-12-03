import { OperationalLogs } from '../../../../libs/operational-logs/operational-logs.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon from 'argon2';
import { randomBytes } from 'node:crypto';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { SignInRequestDto } from './signin-user.request.dto';
import { AuthTokenService } from '../../token.service';

@Injectable()
export class SignInUserService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokenService: AuthTokenService,
    private readonly logs: OperationalLogs,
  ) {}

  async execute(body: SignInRequestDto, userAgent?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: body.email, deletedAt: null, disabledAt: null },
      select: { id: true, password: true },
    });
    const passwordHash =
      user?.password ??
      (await (this.dummyHash ??= argon.hash(randomBytes(32))));
    const matches = await argon.verify(passwordHash, body.password);
    if (!user?.password || !matches) {
      this.logs.record('warn', 'auth.sign_in_rejected', 'auth');
      throw new UnauthorizedException('Invalid email or password');
    }
    const session = await this.tokenService.signToken(user.id, { userAgent });
    this.logs.record('info', 'auth.signed_in', 'auth', { actorId: user.id });
    return session;
  }
}
