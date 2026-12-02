import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { type AccessClaims, accessJwt, activeSession } from '../token.service';

export interface AuthenticatedUser {
  id: number;
  sessionId: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    super({
      ...accessJwt,
      algorithms: ['HS256'],
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: AccessClaims) {
    const where = activeSession(payload);
    if (!where) return null;
    const session = await this.prisma.authSession.findFirst({
      where,
      select: {
        user: { select: { id: true, email: true, role: true, profile: true } },
      },
    });
    return session ? { ...session.user, sessionId: payload.sid } : null;
  }
}
