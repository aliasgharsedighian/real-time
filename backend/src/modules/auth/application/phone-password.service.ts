import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon from 'argon2';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { lockChatAccounts } from '../../../gateway/chat/chat-access';
import { ChatGateway } from '../../../gateway/chat/gateway';
import { PrismaService } from '../../../libs/db/prisma/prisma.service';
import { AuthTokenService } from '../token.service';
import type { AuthenticatedUser } from '../strategy/jwt.strategy';
import { ChangePasswordDto, CompletePhonePasswordDto, PhonePasswordDto } from './otp.dto';

const grantLifetime = 5 * 60_000;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const unavailable = () => new UnauthorizedException('Your verification has expired. Verify your phone again.');

@Injectable()
export class PhonePasswordService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly db: PrismaService,
    private readonly tokens: AuthTokenService,
    private readonly gateway: ChatGateway,
  ) {}

  async grant(tx: Prisma.TransactionClient, phoneNumber: string, accountId: number | null, accountVersion: number | null) {
    const id = randomUUID();
    const secret = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + grantLifetime);
    await tx.phonePasswordGrant.create({
      data: { id, tokenHash: hash(secret), phoneNumber, accountId, accountVersion, expiresAt },
    });
    return { grantId: id, expiresAt, secret };
  }

  async signIn({ mobileNumber, password }: PhonePasswordDto, userAgent?: string) {
    const phoneNumber = '+98' + mobileNumber.slice(1);
    const rejected = () => new UnauthorizedException('Invalid mobile number or password.');
    const user = await this.db.user.findUnique({
      where: { phoneNumber, disabledAt: null, deletedAt: null },
      select: { id: true, password: true, phoneLoginVersion: true },
    });
    const candidate = user?.password ?? await (this.dummyHash ??= argon.hash(randomBytes(32)));
    if (!(await argon.verify(candidate, password)) || !user?.password) throw rejected();

    return this.db.$transaction(async (tx) => {
      await lockChatAccounts(tx, [user.id]);
      if (!(await tx.user.findUnique({
        where: { id: user.id, phoneNumber, disabledAt: null, deletedAt: null, phoneLoginVersion: user.phoneLoginVersion },
        select: { id: true },
      }))) throw rejected();
      return this.tokens.signToken(user.id, { tx, userAgent });
    });
  }

  async change(user: AuthenticatedUser, { currentPassword, password, confirmPassword }: ChangePasswordDto) {
    if (password !== confirmPassword) throw new BadRequestException('Passwords do not match.');
    if (password === currentPassword) throw new BadRequestException('Choose a different password.');

    const account = await this.db.user.findUnique({
      where: { id: user.id, disabledAt: null, deletedAt: null },
      select: { password: true, phoneLoginVersion: true },
    });
    if (!account) throw new UnauthorizedException();
    if (!account.password) throw new ConflictException('Sign out and verify your phone to set a password.');
    if (!(await argon.verify(account.password, currentPassword))) {
      throw new BadRequestException('The current password is incorrect.');
    }
    const passwordHash = await argon.hash(password);

    const revoked = await this.db.$transaction(async (tx) => {
      await lockChatAccounts(tx, [user.id]);
      const session = await tx.authSession.findUnique({
        where: { id: user.sessionId, userId: user.id, expiresAt: { gt: new Date() },
          user: { disabledAt: null, deletedAt: null } },
        select: { id: true },
      });
      if (!session) throw new UnauthorizedException();

      const updated = await tx.user.updateMany({
        where: { id: user.id, password: account.password, phoneLoginVersion: account.phoneLoginVersion },
        data: { password: passwordHash, phoneLoginVersion: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException('Your account credentials changed. Try again.');

      const where = { userId: user.id, id: { not: user.sessionId } };
      const sessions = await tx.authSession.findMany({ where, select: { id: true } });
      await tx.authSession.deleteMany({ where });
      return sessions;
    });

    for (const { id } of revoked) this.gateway.sessionRevoked(id);
  }

  async complete(body: CompletePhonePasswordDto, secret?: string, userAgent?: string) {
    if (body.password !== body.confirmPassword) throw new BadRequestException('Passwords do not match.');
    if (!secret) throw unavailable();
    const where = { id: body.grantId, tokenHash: hash(secret) };
    const grant = await this.db.phonePasswordGrant.findUnique({
      where: { ...where, expiresAt: { gt: new Date() } },
    });
    if (!grant) throw unavailable();
    const password = await argon.hash(body.password);

    const result = await this.db.$transaction(async (tx) => {
      const consumed = await tx.phonePasswordGrant.deleteMany({
        where: { ...where, expiresAt: { gt: new Date() } },
      });
      if (!consumed.count) throw unavailable();

      const { accountId, accountVersion, phoneNumber } = grant;
      if (accountId !== null) await lockChatAccounts(tx, [accountId]);
      if (grant.expiresAt <= new Date()) throw unavailable();
      const user = await tx.user.findUnique({
        where: { phoneNumber },
        select: { id: true, phoneLoginVersion: true, disabledAt: true, deletedAt: true },
      });
      if ((user?.id ?? null) !== accountId || (user?.phoneLoginVersion ?? null) !== accountVersion ||
          user?.disabledAt || user?.deletedAt) throw unavailable();

      const account = user ? await tx.user.update({
        where: { id: user.id },
        data: { password, phoneLoginVersion: { increment: 1 } },
        select: { id: true },
      }) : await tx.user.create({
        data: { phoneNumber, password, profile: { create: { firstname: '', lastname: '' } } },
        select: { id: true },
      });
      if (user) await tx.authSession.deleteMany({ where: { userId: user.id } });
      const session = await this.tokens.signToken(account.id, { tx, userAgent });
      return { session, existingUserId: user?.id };
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw unavailable();
      throw error;
    });

    if (result.existingUserId) this.gateway.disconnectAccount(result.existingUserId);
    return result.session;
  }
}
