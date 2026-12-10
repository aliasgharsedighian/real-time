import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type PhoneLoginOtp } from '@prisma/client';
import { createCipheriv, createDecipheriv, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { lockChatAccounts } from '../../../gateway/chat/chat-access';
import { PrismaService } from '../../../libs/db/prisma/prisma.service';
import { OperationalLogs } from '../../../libs/operational-logs/operational-logs.service';
import { audit, pageWindow } from '../../admin/admin-write';
import { AuthTokenService } from '../token.service';
import { VerifyOtpDto } from './otp.dto';

const lifetime = 3 * 60_000;
const cooldown = 60_000;
const maxAttempts = 5;
const cleanupInterval = 5_000;

function invalidCode() {
  return new UnauthorizedException('The code is invalid or expired. Check it or request a new code after it expires.');
}

function seal(key: Buffer, id: string, phone: string, code: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(id + phone));
  return Buffer.concat([nonce, cipher.update(code), cipher.final(), cipher.getAuthTag()]).toString('base64url');
}

function unseal(key: Buffer, otp: PhoneLoginOtp) {
  const data = Buffer.from(otp.sealedCode!, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
    .setAAD(Buffer.from(otp.id + otp.phoneNumber))
    .setAuthTag(data.subarray(-16));
  return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]);
}

@Injectable()
export class OtpService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: PrismaService,
    private readonly tokens: AuthTokenService,
    private readonly config: ConfigService,
    private readonly logs: OperationalLogs,
  ) {}

  onModuleInit() {
    const cleanup = () => {
      void this.db.phoneLoginOtp.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      }).catch(() => this.logs.record('error', 'auth.otp_cleanup_failed', 'auth'));
    };
    this.timer = setInterval(cleanup, cleanupInterval).unref();
    cleanup();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private key() {
    const key = this.config.get<string>('PHONE_OTP_KEY');
    if (!key) throw new ServiceUnavailableException('Phone sign-in is unavailable.');
    return Buffer.from(key, 'hex');
  }

  private forPhone<T>(phone: string, run: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      // Serialize issuance and attempts across API instances without storing a lock row.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${phone}, 37686))`;
      // Coordinate OTP updates with the periodic expiry delete.
      await tx.$queryRaw`SELECT id FROM "PhoneLoginOtp" WHERE "phoneNumber" = ${phone} FOR UPDATE`;
      return run(tx);
    });
  }

  async request(mobileNumber: string) {
    const phoneNumber = '+98' + mobileNumber.slice(1);
    const key = this.key();
    return this.forPhone(phoneNumber, async (tx) => {
      const now = new Date();
      const previous = await tx.phoneLoginOtp.findUnique({ where: { phoneNumber } });
      if (previous && previous.expiresAt > now && now.getTime() < previous.lastRequestedAt.getTime() + cooldown) {
        throw new HttpException('Wait one minute before requesting another code.', HttpStatus.TOO_MANY_REQUESTS);
      }
      if (previous && previous.expiresAt > now && !previous.consumedAt) {
        // Keep the original expiry and attempt count during resends.
        await tx.phoneLoginOtp.update({ where: { phoneNumber }, data: { lastRequestedAt: now } });
        return { challengeId: previous.id, expiresAt: previous.expiresAt };
      }

      const account = await tx.user.findUnique({
        where: { phoneNumber },
        select: { id: true, phoneLoginVersion: true, disabledAt: true, deletedAt: true },
      });
      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + lifetime);
      const sealedCode = account?.disabledAt || account?.deletedAt
        ? null
        : seal(key, id, phoneNumber, String(randomInt(1_000_000)).padStart(6, '0'));
      const challenge = {
        id, expiresAt, sealedCode, attempts: 0, consumedAt: null, createdAt: now, lastRequestedAt: now,
        accountId: account?.id ?? null,
        accountVersion: account?.phoneLoginVersion ?? null,
      };
      await tx.phoneLoginOtp.upsert({
        where: { phoneNumber },
        create: { phoneNumber, ...challenge },
        update: challenge,
      });
      return { challengeId: id, expiresAt };
    });
  }

  async verify({ mobileNumber, challengeId, code }: VerifyOtpDto, userAgent?: string) {
    const phoneNumber = '+98' + mobileNumber.slice(1);
    const key = this.key();
    const result = await this.forPhone(phoneNumber, async (tx) => {
      const where = { phoneNumber };
      const otp = await tx.phoneLoginOtp.findUnique({ where });
      if (!otp) return null;
      if (otp.expiresAt <= new Date()) {
        await tx.phoneLoginOtp.delete({ where });
        return null;
      }
      if (!otp.sealedCode || otp.id !== challengeId) return null;

      if (!timingSafeEqual(unseal(key, otp), Buffer.from(code))) {
        await tx.phoneLoginOtp.update({
          where,
          data: { attempts: { increment: 1 }, sealedCode: otp.attempts + 1 >= maxAttempts ? null : undefined },
        });
        return null;
      }

      if (otp.accountId !== null) await lockChatAccounts(tx, [otp.accountId]);
      const account = await tx.user.findUnique({
        where,
        select: { id: true, phoneLoginVersion: true, disabledAt: true, deletedAt: true },
      });
      if (otp.expiresAt <= new Date()) {
        await tx.phoneLoginOtp.delete({ where });
        return null;
      }
      if (
        (account?.id ?? null) !== otp.accountId ||
        (account?.phoneLoginVersion ?? null) !== otp.accountVersion ||
        account?.disabledAt ||
        account?.deletedAt
      ) return null;

      const user = account ?? await tx.user.create({
        data: { phoneNumber, profile: { create: { firstname: '', lastname: '' } } },
        select: { id: true },
      });
      await tx.phoneLoginOtp.update({ where, data: { sealedCode: null, consumedAt: new Date() } });
      const session = await this.tokens.signToken(user.id, { tx, userAgent });
      return { id: user.id, session };
    }).catch((error: unknown) => {
      // An administrator may bind the number while a first login is being verified.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw invalidCode();
      throw error;
    });

    if (!result) throw invalidCode();
    this.logs.record('info', 'auth.otp_signed_in', 'auth', { actorId: result.id });
    return result.session;
  }

  async queue(page?: number) {
    if (!this.config.get('PHONE_OTP_KEY')) return { data: [], total: 0 };
    const where = { expiresAt: { gt: new Date() }, sealedCode: { not: null } };
    const [data, total] = await this.db.$transaction([
      this.db.phoneLoginOtp.findMany({
        where,
        ...pageWindow({ page }),
        orderBy: [{ lastRequestedAt: 'desc' }, { id: 'asc' }],
        select: { id: true, phoneNumber: true, createdAt: true, lastRequestedAt: true, expiresAt: true },
      }),
      this.db.phoneLoginOtp.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return {
      data: data.map((otp) => ({ ...otp, phoneNumber: otp.phoneNumber.replace(/^\+98(9[0-9]{9})$/, '0$1') })),
      total,
    };
  }

  async reveal(id: string, staffId: number, isSuperAdmin: boolean) {
    const key = this.key();
    return this.db.$transaction(async (tx) => {
      const otp = await tx.phoneLoginOtp.findUnique({ where: { id, expiresAt: { gt: new Date() } } });
      if (!otp?.sealedCode) throw new NotFoundException('The code is no longer pending.');
      const account = await tx.user.findUnique({
        where: { phoneNumber: otp.phoneNumber },
        select: { id: true, phoneLoginVersion: true, disabledAt: true, deletedAt: true, role: true },
      });
      if ((account?.id ?? null) !== otp.accountId || (account?.phoneLoginVersion ?? null) !== otp.accountVersion ||
          account?.disabledAt || account?.deletedAt)
        throw new NotFoundException('The code is no longer pending.');

      if (account?.role === 'ADMIN' && !isSuperAdmin) throw new ForbiddenException();
      const code = unseal(key, otp).toString('utf8');
      await audit(tx, staffId, 'otp.revealed', id);
      return { code, expiresAt: otp.expiresAt };
    });
  }
}
