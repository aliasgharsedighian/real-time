import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { access, statfs } from 'node:fs/promises';
import { cpus, freemem, totalmem, uptime } from 'node:os';
import { setTimeout } from 'node:timers/promises';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { uploadRoot } from '../files-upload/upload.policy';
import { PresenceService } from '../presence/presence.service';
import { audit, literalSearch, pageWindow, recordError } from './admin-write';
import type { LogListDto, TicketDto, TicketListDto } from './admin.dto';

const DAY = 86_400_000;
const windows = [1, 7, 30];

function cpuTotals() {
  return cpus().reduce(
    ({ idle, total }, { times }) => ({
      idle: idle + times.idle,
      total:
        total + times.user + times.nice + times.sys + times.idle + times.irq,
    }),
    { idle: 0, total: 0 },
  );
}

@Injectable()
export class AdminOperations {
  constructor(
    private readonly db: PrismaService,
    private readonly presence: PresenceService,
  ) {}

  async dashboard() {
    const now = new Date();
    const [counts] = await this.db.$queryRaw<
      {
        registered: number;
        enabled: number;
        active1: number;
        active7: number;
        active30: number;
        new1: number;
        new7: number;
        new30: number;
      }[]
    >`
      SELECT COUNT(*)::int AS registered,
             COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "disabledAt" IS NULL)::int AS enabled,
             COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "disabledAt" IS NULL AND "lastSeenAt" >= ${new Date(now.getTime() - DAY)})::int AS active1,
             COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "disabledAt" IS NULL AND "lastSeenAt" >= ${new Date(now.getTime() - 7 * DAY)})::int AS active7,
             COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND "disabledAt" IS NULL AND "lastSeenAt" >= ${new Date(now.getTime() - 30 * DAY)})::int AS active30,
             COUNT(*) FILTER (WHERE "createdAt" >= ${new Date(now.getTime() - DAY)})::int AS new1,
             COUNT(*) FILTER (WHERE "createdAt" >= ${new Date(now.getTime() - 7 * DAY)})::int AS new7,
             COUNT(*) FILTER (WHERE "createdAt" >= ${new Date(now.getTime() - 30 * DAY)})::int AS new30
      FROM "User"
    `;
    return {
      registered: counts.registered,
      enabled: counts.enabled,
      online: this.presence.onlineCount(),
      periods: windows.map((days) => ({
        days,
        active: counts[`active${days}`],
        registered: counts[`new${days}`],
      })),
      sampledAt: now,
    };
  }

  async system() {
    const start = cpuTotals();
    const [disk, database, storage] = await Promise.all([
      statfs(uploadRoot(), { bigint: true }).catch(() => null),
      this.db.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
      ),
      access(uploadRoot(), 2).then(
        () => true,
        () => false,
      ),
      setTimeout(120),
    ]);
    const end = cpuTotals();
    const ticks = end.total - start.total;
    const total = totalmem();
    const free = freemem();
    return {
      status:
        database && storage && disk && this.presence.server
          ? 'healthy'
          : 'degraded',
      services: {
        api: true,
        database,
        storage,
        realtime: Boolean(this.presence.server),
      },
      cpuPercent:
        ticks > 0
          ? Math.round((1 - (end.idle - start.idle) / ticks) * 100)
          : null,
      ramBytes: total,
      ramUsedBytes: total - free,
      processRssBytes: process.memoryUsage().rss,
      disk: disk
        ? {
            totalBytes: (disk.blocks * disk.bsize).toString(),
            usedBytes: ((disk.blocks - disk.bfree) * disk.bsize).toString(),
            availableBytes: (disk.bavail * disk.bsize).toString(),
          }
        : null,
      uptimeSeconds: Math.floor(uptime()),
      sampledAt: new Date(),
    };
  }

  async logs(query: LogListDto) {
    const search = literalSearch(query.search?.trim() ?? '');
    const where: Prisma.OperationalLogWhereInput = {
      level: query.level,
      source: query.source,
      ...(search && {
        OR: [
          { event: { contains: search, mode: 'insensitive' } },
          { source: { contains: search, mode: 'insensitive' } },
          {
            details: {
              path: ['errorCode'],
              string_contains: search,
              mode: 'insensitive',
            },
          },
        ],
      }),
    };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.operationalLog.findMany({
          where,
          ...pageWindow(query),
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            occurredAt: true,
            level: true,
            event: true,
            source: true,
            details: true,
          },
        }),
        this.db.operationalLog.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      data: rows.map(({ details, ...row }) => {
        const safe = {};
        if (details && typeof details === 'object' && !Array.isArray(details))
          for (const key of [
            'errorCode',
            'status',
            'durationMs',
            'method',
            'route',
          ] as const) {
            const value = details[key];
            if (typeof value === 'string' || typeof value === 'number')
              safe[key] = value;
          }
        return { ...row, details: safe };
      }),
      total,
    };
  }

  async auditEntries(query: LogListDto) {
    const search = literalSearch(query.search?.trim() ?? '');
    const where: Prisma.AdminAuditWhereInput = search
      ? {
          OR: [
            { action: { contains: search, mode: 'insensitive' } },
            { target: { contains: search } },
          ],
        }
      : {};
    const [data, total] = await this.db.$transaction(
      [
        this.db.adminAudit.findMany({
          where,
          ...pageWindow(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
        this.db.adminAudit.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { data, total };
  }

  async tickets(query: TicketListDto) {
    const search = literalSearch(query.search?.trim() ?? '');
    const where: Prisma.SupportTicketWhereInput = {
      ...(query.status && {
        resolvedAt: query.status === 'resolved' ? { not: null } : null,
      }),
      ...(search && { subject: { contains: search, mode: 'insensitive' } }),
    };
    const [data, total] = await this.db.$transaction(
      [
        this.db.supportTicket.findMany({
          where,
          ...pageWindow(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
        this.db.supportTicket.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { data, total };
  }

  createTicket(userId: number, dto: TicketDto) {
    return this.db.supportTicket.create({
      data: {
        userId,
        subject: dto.subject.trim(),
        description: dto.description.trim(),
      },
      select: { id: true },
    });
  }

  async updateTicket(id: number, resolved: boolean, actor: number) {
    await this.db
      .$transaction(async (tx) => {
        await tx.supportTicket.update({
          where: { id },
          data: { resolvedAt: resolved ? new Date() : null },
        });
        await audit(
          tx,
          actor,
          resolved ? 'ticket.resolved' : 'ticket.reopened',
          String(id),
        );
      })
      .catch(recordError);
  }
}
