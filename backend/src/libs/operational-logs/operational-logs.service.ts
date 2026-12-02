import {
  BeforeApplicationShutdown,
  Injectable,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { writeSync } from 'node:fs';
import { PrismaService } from '../db/prisma/prisma.service';

type Level = 'info' | 'warn' | 'error';
type Details = {
  actorId?: number;
  chatId?: number;
  targetUserId?: number;
  method?: string;
  route?: string;
  status?: number;
  durationMs?: number;
  errorCode?: string;
  count?: number;
  signal?: string;
  operation?: string;
  rssBytes?: number;
  uptimeSeconds?: number;
  suppressed?: number;
};
type Entry = Prisma.OperationalLogCreateManyInput;

const instanceId = randomUUID();
const queueLimit = 3000;
const flushIntervalMs = 5 * 60_000;
const retentionMs = 30 * 24 * 60 * 60 * 1000;
const incidentIntervalMs = 10_000;

export function operationalErrorCode(error: unknown): string {
  const code =
    error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code
      : error instanceof Prisma.PrismaClientInitializationError
        ? error.errorCode
        : undefined;
  if (code && /^P\d{4}$/.test(code)) return code;
  if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    [
      'EACCES',
      'EADDRINUSE',
      'EADDRNOTAVAIL',
      'EIO',
      'EMFILE',
      'ENOENT',
      'ENOSPC',
      'EPERM',
      'EROFS',
    ].includes(error.code)
  )
    return error.code;
  return error instanceof TypeError ? 'type_error' : 'unexpected_error';
}

function output(entry: Entry) {
  const line = JSON.stringify(entry);
  if (entry.level === 'error') console.error(line);
  else console.log(line);
}

function makeEntry(
  level: Level,
  event: string,
  source: string,
  { actorId, ...details }: Details,
): Entry {
  return {
    id: randomUUID(),
    occurredAt: new Date(),
    instanceId,
    level,
    event,
    source,
    actorId,
    details,
  };
}

export function reportStartupFailure(error: unknown) {
  const entry = makeEntry('error', 'server.start_failed', 'server', {
    errorCode: operationalErrorCode(error),
  });
  writeSync(process.stderr.fd, JSON.stringify(entry) + '\n');
}

@Injectable()
export class OperationalLogs
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly queue: Entry[] = [];
  private readonly incidents = new Map<
    string,
    { at: number; suppressed: number }
  >();
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private closing = false;
  private storageAvailable?: boolean;
  private databaseAvailable?: boolean;
  private dropped = 0;
  private nextCleanup = 0;

  constructor(private readonly prisma: PrismaService) {}

  record(level: Level, event: string, source: string, details: Details = {}) {
    if (level !== 'info') {
      // Only code-defined sources, events, operations and route templates are used.
      const key = JSON.stringify([
        source,
        event,
        details.operation,
        details.method,
        details.route,
        details.status,
        details.errorCode,
      ]);
      const now = Date.now();
      const last = this.incidents.get(key);
      if (last && now - last.at < incidentIntervalMs) {
        last.suppressed++;
        return;
      }
      this.incidents.set(key, { at: now, suppressed: 0 });
      this.enqueue(
        makeEntry(level, event, source, {
          ...details,
          suppressed: last?.suppressed || undefined,
        }),
      );
      return;
    }
    this.enqueue(makeEntry(level, event, source, details));
  }

  private enqueue(entry: Entry) {
    output(entry);
    if (this.queue.length < queueLimit) {
      this.queue.push(entry);
    } else {
      this.dropped++;
      if (this.dropped === 1)
        this.reportStorage('error', 'log_store.queue_full');
    }
  }

  onApplicationBootstrap() {
    this.timer = setInterval(() => {
      if (!this.running && !this.closing)
        this.running = this.maintain().finally(() => {
          this.running = undefined;
        });
    }, flushIntervalMs);
    this.timer.unref();
  }

  async beforeApplicationShutdown(signal?: string) {
    this.record('info', 'server.stopping', 'server', { signal });
    this.closing = true;
    clearInterval(this.timer);
    let deadline: NodeJS.Timeout | undefined;
    const shutdownFlush = async () => {
      await this.running;
      await this.flush();
    };
    try {
      await Promise.race([
        shutdownFlush(),
        new Promise<void>((resolve) => {
          deadline = setTimeout(resolve, 2000);
        }),
      ]);
    } finally {
      clearTimeout(deadline);
    }
  }

  private async maintain() {
    this.record('info', 'server.heartbeat', 'server', {
      rssBytes: process.memoryUsage.rss(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
    await this.probeDatabase();
    if (this.closing) return;

    await this.flush();
    const now = Date.now();
    if (
      this.closing ||
      this.storageAvailable === false ||
      now < this.nextCleanup
    )
      return;

    this.nextCleanup = now + 60 * 60 * 1000;
    try {
      const removed = await this.prisma.$executeRaw`
        DELETE FROM "OperationalLog" WHERE id IN (
          SELECT id FROM "OperationalLog" WHERE "occurredAt" < ${new Date(now - retentionMs)}
          ORDER BY "occurredAt", id LIMIT 5000
        )
      `;
      if (removed === 5000) this.nextCleanup = now;
    } catch (error) {
      this.record('error', 'log_store.cleanup_failed', 'operational_logs', {
        errorCode: operationalErrorCode(error),
      });
    }
  }

  private async probeDatabase() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      if (this.databaseAvailable !== false)
        this.record('error', 'database.unreachable', 'database', {
          errorCode: operationalErrorCode(error),
        });
      this.databaseAvailable = false;
      return;
    }
    if (this.databaseAvailable !== true)
      this.record('info', 'database.reachable', 'database');
    this.databaseAvailable = true;
  }

  private async flush() {
    const batch = this.queue.slice();
    if (!batch.length) return;
    try {
      // Keep IDs stable across retries if a write committed before the connection failed.
      await this.prisma.operationalLog.createMany({
        data: batch,
        skipDuplicates: true,
      });
    } catch (error) {
      if (this.storageAvailable !== false)
        this.reportStorage('error', 'log_store.write_failed', {
          errorCode: operationalErrorCode(error),
        });
      this.storageAvailable = false;
      return;
    }
    this.queue.splice(0, batch.length);
    if (this.storageAvailable === false)
      this.record('info', 'log_store.write_recovered', 'operational_logs');
    if (this.dropped) {
      const count = this.dropped;
      this.dropped = 0;
      this.record('info', 'log_store.entries_dropped', 'operational_logs', {
        count,
      });
    }
    this.storageAvailable = true;
  }

  private reportStorage(level: Level, event: string, details: Details = {}) {
    output(makeEntry(level, event, 'operational_logs', details));
  }
}
