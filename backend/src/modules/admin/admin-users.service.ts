import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as argon from 'argon2';
import { ChatGateway } from '../../gateway/chat/gateway';
import { lockChatAccounts } from '../../gateway/chat/chat-access';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import {
  activeSubscription,
  directContactCount,
  effectiveEntitlement,
  storageUsage,
} from './entitlements';
import { audit, literalSearch, pageWindow, recordError } from './admin-write';
import { CreateUserDto, EditUserDto, UserListDto } from './admin.dto';

const summary = {
  id: true,
  username: true,
  email: true,
  phoneNumber: true,
  createdAt: true,
  disabledAt: true,
  deletedAt: true,
  profile: { select: { firstname: true, lastname: true } },
} satisfies Prisma.UserSelect;

function accountStatus(user: {
  deletedAt: Date | null;
  disabledAt: Date | null;
}) {
  return user.deletedAt ? 'deleted' : user.disabledAt ? 'disabled' : 'active';
}

@Injectable()
export class AdminUsers {
  constructor(
    private readonly db: PrismaService,
    private readonly gateway: ChatGateway,
  ) {}

  async list(query: UserListDto) {
    const {
      status,
      since,
      until,
      sort = 'createdAt',
      direction = 'desc',
      planId,
    } = query;
    if (since && until && new Date(since) >= new Date(until))
      throw new BadRequestException(
        'The end date must be after the start date',
      );
    const terms =
      query.search?.trim().split(/\s+/).filter(Boolean).map(literalSearch) ??
      [];
    const current = activeSubscription(new Date());
    const where: Prisma.UserWhereInput = {
      createdAt: {
        gte: since ? new Date(since) : undefined,
        lt: until ? new Date(until) : undefined,
      },
      ...(status === 'deleted' && { deletedAt: { not: null } }),
      ...(status === 'disabled' && {
        deletedAt: null,
        disabledAt: { not: null },
      }),
      ...(status === 'active' && { deletedAt: null, disabledAt: null }),
      ...(planId === 0 && { subscriptions: { none: current } }),
      ...(planId && { subscriptions: { some: { ...current, planId } } }),
      AND: terms.map((term) => {
        const match = { contains: term, mode: 'insensitive' as const };
        return {
          OR: [
            { email: match },
            { phoneNumber: match },
            { username: match },
            { profile: { firstname: match } },
            { profile: { lastname: match } },
          ],
        };
      }),
    };
    const order: Prisma.UserOrderByWithRelationInput[] =
      sort === 'status'
        ? [
            {
              deletedAt: {
                sort: direction,
                nulls: direction === 'asc' ? 'first' : 'last',
              },
            },
            {
              disabledAt: {
                sort: direction,
                nulls: direction === 'asc' ? 'first' : 'last',
              },
            },
          ]
        : sort === 'firstname'
          ? [{ profile: { firstname: direction } }]
          : [{ [sort]: direction }];
    const [rows, total] = await this.db.$transaction(
      [
        this.db.user.findMany({
          where,
          ...pageWindow(query),
          orderBy: [...order, { id: 'asc' }],
          select: {
            ...summary,
            subscriptions: {
              where: current,
              orderBy: { id: 'desc' },
              take: 1,
              select: { plan: { select: { id: true, name: true } } },
            },
          },
        }),
        this.db.user.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: rows.map(({ subscriptions, ...user }) => ({
        ...user,
        status: accountStatus(user),
        plan: subscriptions[0]?.plan ?? null,
      })),
      total,
    };
  }

  async detail(id: number) {
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id },
          select: summary,
        });
        if (!user) throw new NotFoundException('Account unavailable');
        const [limit, usage, contacts] = await Promise.all([
          effectiveEntitlement(tx, id),
          storageUsage(tx, id),
          directContactCount(tx, id),
        ]);
        const remaining =
          limit.storageBytes > usage.usedBytes
            ? limit.storageBytes - usage.usedBytes
            : 0n;
        return {
          ...user,
          status: accountStatus(user),
          plan: limit.plan,
          usage: {
            fileCount: usage.fileCount,
            usedBytes: usage.usedBytes.toString(),
            storageBytes: limit.storageBytes.toString(),
            remainingBytes: remaining.toString(),
            storageOverrideBytes:
              limit.storageOverrideBytes?.toString() ?? null,
            contacts,
            contactLimit: limit.contactLimit,
          },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async create(dto: CreateUserDto, actor: number) {
    if (!dto.email)
      throw new BadRequestException(
        'An email is required for password sign-in',
      );
    const password = await argon.hash(dto.password);
    return this.db
      .$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            username: dto.username?.toLowerCase(),
            phoneNumber: dto.phoneNumber,
            password,
            disabledAt: dto.status === 'disabled' ? new Date() : null,
            profile: {
              create: { firstname: dto.firstname, lastname: dto.lastname },
            },
          },
          select: { id: true },
        });
        await audit(tx, actor, 'user.created', String(user.id));
        return user;
      })
      .catch(recordError);
  }

  async edit(id: number, dto: EditUserDto, actor: number) {
    const disconnected = await this.db
      .$transaction(async (tx) => {
        await lockChatAccounts(tx, [id]);
        const old = await tx.user.findUnique({
          where: { id, deletedAt: null },
          select: { disabledAt: true, email: true, phoneNumber: true },
        });
        if (!old) throw new NotFoundException('Account unavailable');
        if (
          !(dto.email === undefined ? old.email : dto.email) &&
          !(dto.phoneNumber === undefined ? old.phoneNumber : dto.phoneNumber)
        )
          throw new BadRequestException(
            'Keep an email or phone number on this account',
          );
        const disabledAt =
          dto.status === 'disabled'
            ? (old.disabledAt ?? new Date())
            : dto.status === 'active'
              ? null
              : old.disabledAt;
        const phoneLoginChanged =
          (dto.phoneNumber !== undefined && dto.phoneNumber !== old.phoneNumber) ||
          Boolean(disabledAt) !== Boolean(old.disabledAt);
        const profile = { firstname: dto.firstname, lastname: dto.lastname };
        await tx.user.update({
          where: { id },
          data: {
            email: dto.email,
            phoneNumber: dto.phoneNumber,
            disabledAt,
            ...(phoneLoginChanged ? { phoneLoginVersion: { increment: 1 } } : {}),
            username:
              dto.username === null ? null : dto.username?.toLowerCase(),
            ...(dto.firstname !== undefined || dto.lastname !== undefined
              ? { profile: { upsert: { create: profile, update: profile } } }
              : {}),
          },
        });
        const revoked = Boolean(
          disabledAt ||
            (dto.email !== undefined && dto.email !== old.email) ||
            (dto.phoneNumber !== undefined &&
              dto.phoneNumber !== old.phoneNumber),
        );
        if (revoked) {
          await tx.authSession.deleteMany({ where: { userId: id } });
          await tx.pushSubscription.deleteMany({ where: { userId: id } });
          await tx.oTP.deleteMany({ where: { userId: id } });
        }
        await audit(tx, actor, 'user.updated', String(id), {
          fields: Object.keys(dto).filter(
            (key) => dto[key as keyof EditUserDto] !== undefined,
          ),
          previousStatus: accountStatus({
            deletedAt: null,
            disabledAt: old.disabledAt,
          }),
          status: accountStatus({ deletedAt: null, disabledAt }),
        });
        return revoked;
      })
      .catch(recordError);
    if (disconnected) this.gateway.disconnectAccount(id);
  }

  async storage(id: number, storageBytes: number | null, actor: number) {
    await this.db.$transaction(async (tx) => {
      await lockChatAccounts(tx, [id]);
      const old = await tx.user.findUnique({
        where: { id, deletedAt: null },
        select: { storageOverrideBytes: true },
      });
      if (!old) throw new NotFoundException('Account unavailable');
      await tx.user.update({
        where: { id },
        data: {
          storageOverrideBytes:
            storageBytes === null ? null : BigInt(storageBytes),
        },
      });
      await audit(tx, actor, 'user.storage_changed', String(id), {
        from: old.storageOverrideBytes?.toString() ?? null,
        to: storageBytes?.toString() ?? null,
      });
    });
  }
}
