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
  ) {}

  async execute(body: SignInRequestDto, userAgent?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: body.email, deletedAt: null },
      select: { id: true, password: true },
    });
    const passwordHash =
      user?.password ??
      (await (this.dummyHash ??= argon.hash(randomBytes(32))));
    const matches = await argon.verify(passwordHash, body.password);
    if (!user?.password || !matches)
      throw new UnauthorizedException('Invalid email or password');
    return this.tokenService.signToken(user.id, { userAgent });
  }
}
