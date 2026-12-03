import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UserSubscription } from '@prisma/client';
import { lockChatAccounts } from '../../gateway/chat/chat-access';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { activeSubscription } from './entitlements';
import { audit, recordError } from './admin-write';
import type { LimitsDto, PlanDto, SubscriptionChangeDto } from './admin.dto';

export function addCalendarMonths(date: Date, months: number) {
  const end = new Date(date);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + months);
  const last = new Date(end);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(last.getUTCDate(), date.getUTCDate()));
  return end;
}
const planSelect = { id: true, name: true } as const;
const formatLimits = <T extends { storageBytes: bigint }>(record: T) => ({
  ...record,
  storageBytes: record.storageBytes.toString(),
});
const status = (
  item: Pick<UserSubscription, 'cancelledAt' | 'replacedAt' | 'endsAt'>,
  now: Date,
) =>
  item.cancelledAt
    ? 'cancelled'
    : item.replacedAt
      ? 'replaced'
      : item.endsAt <= now
        ? 'expired'
        : 'active';

@Injectable()
export class AdminSubscriptions {
  constructor(private readonly db: PrismaService) {}

  async plans() {
    const [plans, free] = await Promise.all([
      this.db.subscriptionPlan.findMany({
        orderBy: [{ months: 'asc' }, { id: 'asc' }],
      }),
      this.db.freeEntitlement.findUniqueOrThrow({ where: { id: 1 } }),
    ]);
    return { plans: plans.map(formatLimits), free: formatLimits(free) };
  }

  async savePlan(dto: PlanDto, actor: number, id?: number) {
    return this.db
      .$transaction(async (tx) => {
        const data = {
          ...dto,
          name: dto.name.trim(),
          storageBytes: BigInt(dto.storageBytes),
          contactLimit: dto.contactLimit ?? null,
        };
        const plan =
          id === undefined
            ? await tx.subscriptionPlan.create({ data })
            : await tx.subscriptionPlan.update({ where: { id }, data });
        await audit(
          tx,
          actor,
          id === undefined ? 'plan.created' : 'plan.updated',
          String(plan.id),
          {
            months: plan.months,
            storageBytes: plan.storageBytes.toString(),
            contactLimit: plan.contactLimit,
            enabled: plan.enabled,
          },
        );
        return { id: plan.id };
      })
      .catch(recordError);
  }

  async saveFree(dto: LimitsDto, actor: number) {
    await this.db.$transaction(async (tx) => {
      await tx.freeEntitlement.update({
        where: { id: 1 },
        data: {
          storageBytes: BigInt(dto.storageBytes),
          contactLimit: dto.contactLimit ?? null,
        },
      });
      await audit(tx, actor, 'limits.free_updated', 'free', {
        storageBytes: String(dto.storageBytes),
        contactLimit: dto.contactLimit ?? null,
      });
    });
  }

  async history(userId: number) {
    if (
      !(await this.db.user.findUnique({
        where: { id: userId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Account unavailable');
    const now = new Date();
    const rows = await this.db.userSubscription.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
      include: { plan: { select: planSelect } },
    });
    return rows.map(({ userId: _userId, ...row }) => ({
      ...row,
      status: status(row, now),
    }));
  }

  async change(
    userId: number,
    { action, planId }: SubscriptionChangeDto,
    actor: number,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockChatAccounts(tx, [userId]);
      if (
        !(await tx.user.findUnique({
          where: { id: userId, deletedAt: null },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Account unavailable');
      const now = new Date();
      const current = await tx.userSubscription.findFirst({
        where: { userId, ...activeSubscription(now) },
        orderBy: { id: 'desc' },
      });
      if (action === 'assign' ? current : !current)
        throw new ConflictException(
          action === 'assign'
            ? 'Account already has an active subscription'
            : 'No active subscription',
        );
      if (
        (action === 'assign' || action === 'change') !==
        (planId !== undefined)
      )
        throw new BadRequestException(
          'Supply a plan only when assigning or changing a subscription',
        );
      if (action === 'cancel') {
        await tx.userSubscription.update({
          where: { id: current!.id },
          data: { cancelledAt: now },
        });
        await audit(tx, actor, 'subscription.cancel', String(userId), {
          previousId: current!.id,
        });
        return { id: current!.id };
      }
      const plan = await tx.subscriptionPlan.findUnique({
        where: { id: planId ?? current!.planId, enabled: true },
      });
      if (!plan) throw new NotFoundException('Enabled plan unavailable');
      if (action === 'change' && current!.planId === plan.id)
        throw new BadRequestException(
          'Choose a different plan or renew the current one',
        );
      if (current)
        await tx.userSubscription.update({
          where: { id: current.id },
          data: { replacedAt: now },
        });
      const row = await tx.userSubscription.create({
        data: {
          userId,
          planId: plan.id,
          startsAt: now,
          endsAt: addCalendarMonths(
            action === 'renew' ? current!.endsAt : now,
            plan.months,
          ),
        },
      });
      await audit(tx, actor, 'subscription.' + action, String(userId), {
        id: row.id,
        previousId: current?.id ?? null,
        planId: plan.id,
        endsAt: row.endsAt.toISOString(),
      });
      return { id: row.id };
    });
  }
}
