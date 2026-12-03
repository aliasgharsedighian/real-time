import { OperationalLogs } from '../../libs/operational-logs/operational-logs.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { browserDevice } from './session-device';
import { lockActiveAccount } from '../../gateway/chat/chat-access';

const accessSeconds = 15 * 60;
const sessionMilliseconds = 7 * 24 * 60 * 60 * 1000;
export const accessJwt = { issuer: 'batgram', audience: 'batgram-api' };

export interface AccessClaims {
  sub: number;
  sid: string;
  exp: number;
}

export function activeSession(
  payload: AccessClaims,
): Prisma.AuthSessionWhereInput | undefined {
  if (
    !Number.isSafeInteger(payload.sub) ||
    payload.sub <= 0 ||
    typeof payload.sid !== 'string' ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(payload.sid) ||
    !Number.isFinite(payload.exp)
  )
    return;
  return {
    id: payload.sid,
    userId: payload.sub,
    expiresAt: { gt: new Date() },
    user: { deletedAt: null, disabledAt: null },
  };
}

const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const newRefreshToken = () => randomBytes(32).toString('base64url');

@Injectable()
export class AuthTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly logs: OperationalLogs,
  ) {}

  async signToken(
    userId: number,
    {
      tx,
      userAgent,
    }: { tx?: Prisma.TransactionClient; userAgent?: string } = {},
  ) {
    const refreshToken = newRefreshToken();
    const expiresAt = new Date(Date.now() + sessionMilliseconds);
    const issue = async (db: Prisma.TransactionClient) => {
      await lockActiveAccount(db, userId);
      const session = await db.authSession.create({
        data: {
          userId,
          expiresAt,
          refreshHash: hash(refreshToken),
          deviceName: browserDevice(userAgent),
          lastActiveAt: new Date(),
        },
      });
      return this.credentials(session, refreshToken);
    };
    return tx ? issue(tx) : this.prisma.$transaction(issue);
  }

  async rotate(refreshToken?: string, expectedId?: string, userAgent?: string) {
    if (!refreshToken) throw new UnauthorizedException('Invalid refresh token');
    const refreshHash = hash(refreshToken);
    const session = await this.prisma.authSession.findUnique({
      where: { refreshHash },
    });
    if (!session || (expectedId !== undefined && session.id !== expectedId))
      throw new UnauthorizedException('Invalid refresh token');

    const next = newRefreshToken();
    const credentials = await this.credentials(session, next);
    const updated = await this.prisma.authSession.updateMany({
      where: {
        id: session.id,
        refreshHash,
        expiresAt: { gt: new Date() },
        user: { deletedAt: null, disabledAt: null },
      },
      data: {
        refreshHash: hash(next),
        lastActiveAt: new Date(),
        deviceName: session.deviceName ?? browserDevice(userAgent),
      },
    });
    if (!updated.count)
      throw new UnauthorizedException('Invalid refresh token');
    return credentials;
  }

  async revoke(refreshToken?: string, expectedId?: string) {
    if (!refreshToken) return null;
    const refreshHash = hash(refreshToken);
    const session = await this.prisma.authSession.findUnique({
      where: { refreshHash },
      select: { id: true, userId: true },
    });
    if (expectedId !== undefined && session?.id !== expectedId)
      throw new UnauthorizedException('Session changed');
    if (!session) return null;
    const deleted = await this.prisma.authSession.deleteMany({
      where: { id: session.id, refreshHash },
    });
    if (!deleted.count) throw new UnauthorizedException('Session changed');
    this.logs.record('info', 'auth.signed_out', 'auth', {
      actorId: session.userId,
    });
    return session.id;
  }

  private async credentials(
    session: { id: string; userId: number; expiresAt: Date },
    refreshToken: string,
  ) {
    const exp = Math.min(
      Math.floor(Date.now() / 1000) + accessSeconds,
      Math.floor(session.expiresAt.getTime() / 1000),
    );
    const accessToken = await this.jwt.signAsync(
      { sub: session.userId, sid: session.id, exp },
      {
        ...accessJwt,
        algorithm: 'HS256',
        jwtid: randomUUID(),
        secret: process.env.JWT_SECRET,
      },
    );
    return {
      accessToken,
      refreshToken,
      sessionId: session.id,
      expiresAt: session.expiresAt,
    };
  }
}
