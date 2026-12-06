import {
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export const activeSubscription = (now: Date) => ({
  startsAt: { lte: now },
  endsAt: { gt: now },
  cancelledAt: null,
  replacedAt: null,
});
export const freeStorageBytes = 1_073_741_824n;

export async function effectiveEntitlement(
  db: Prisma.TransactionClient,
  userId: number,
) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      storageOverrideBytes: true,
      subscriptions: {
        where: activeSubscription(new Date()),
        orderBy: { id: 'desc' },
        take: 1,
        select: {
          plan: {
            select: {
              id: true,
              name: true,
              storageBytes: true,
              contactLimit: true,
            },
          },
        },
      },
    },
  });
  if (!user) throw new NotFoundException('Account unavailable');
  const plan = user.subscriptions[0]?.plan;
  const limits =
    plan ?? (await db.freeEntitlement.findUnique({ where: { id: 1 } }));
  return {
    plan: plan ? { id: plan.id, name: plan.name } : null,
    storageOverrideBytes: user.storageOverrideBytes,
    storageBytes:
      user.storageOverrideBytes ?? limits?.storageBytes ?? freeStorageBytes,
    contactLimit: limits?.contactLimit ?? null,
  };
}

export async function storageUsage(
  db: Prisma.TransactionClient,
  userId: number,
) {
  const [usage] = await db.$queryRaw<
    { usedBytes: bigint; fileCount: number }[]
  >`
    SELECT COALESCE(SUM("size"::bigint), 0)::bigint AS "usedBytes",
           COUNT(*)::int AS "fileCount" FROM "UploadFile" WHERE "ownerId" = ${userId} AND "expiredAt" IS NULL
  `;
  return usage;
}

export async function requireUploadSpace(
  db: Prisma.TransactionClient,
  userId: number,
  size: number,
) {
  const limits = await effectiveEntitlement(db, userId);
  const usage = await storageUsage(db, userId);
  if (usage.usedBytes + BigInt(size) > limits.storageBytes)
    throw new HttpException(
      'Your account storage limit has been reached.',
      413,
    );
}

export async function directContactCount(
  db: Prisma.TransactionClient,
  userId: number,
) {
  const [result] = await db.$queryRaw<{ count: number }[]>`
    SELECT COUNT(DISTINCT peer."userId")::int AS count
    FROM "ChatParticipant" mine JOIN "Chat" c ON c.id = mine."chatId"
    JOIN "ChatParticipant" peer ON peer."chatId" = c.id AND peer."userId" <> mine."userId"
    JOIN "User" account ON account.id = peer."userId" AND account."deletedAt" IS NULL
    WHERE mine."userId" = ${userId} AND NOT c."isGroup" AND c."savedOwnerId" IS NULL
  `;
  return result.count;
}

export async function requireContactSpace(
  db: Prisma.TransactionClient,
  userId: number,
) {
  const { contactLimit } = await effectiveEntitlement(db, userId);
  if (
    contactLimit !== null &&
    (await directContactCount(db, userId)) >= contactLimit
  )
    throw new ForbiddenException(
      'A participant has reached the direct contact limit.',
    );
}
