import {
  Controller,
  ForbiddenException,
  Get,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaService } from '../db/prisma/prisma.service';
import { OperationalLogsModule } from './operational-logs.module';
import { OperationalLogs } from './operational-logs.service';

@Controller('api/v1/test')
class TestController {
  @Get('items/:id')
  fail() {
    throw new TypeError('private exception message');
  }

  @Get('denied')
  deny() {
    throw new ForbiddenException();
  }
}

function databaseMock() {
  return {
    operationalLog: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
}

describe('operational logs', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('records safe HTTP metadata while preserving error responses', async () => {
    const db = databaseMock();
    const module = await Test.createTestingModule({
      imports: [OperationalLogsModule],
      controllers: [TestController],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    const app: INestApplication = module.createNestApplication();
    await app.init();
    try {
      await request(app.getHttpServer())
        .get('/api/v1/test/items/private-path?token=private-query')
        .set('Authorization', 'Bearer private-header')
        .expect(500, { statusCode: 500, message: 'Internal server error' });
      await request(app.getHttpServer()).get('/api/v1/test/denied').expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/private-missing')
        .expect(404);
    } finally {
      await app.close();
    }

    const entries = db.operationalLog.createMany.mock.calls.flatMap(
      ([{ data }]) => data,
    );
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: 'http.failed',
          level: 'error',
          details: expect.objectContaining({
            method: 'GET',
            route: '/api/v1/test/items/:id',
            status: 500,
            errorCode: 'type_error',
          }),
        }),
        expect.objectContaining({
          event: 'http.rejected',
          details: expect.objectContaining({ status: 403 }),
        }),
      ]),
    );
    expect(JSON.stringify(entries)).not.toContain('private-');
    expect(JSON.stringify(jest.mocked(console.error).mock.calls)).not.toContain(
      'private-',
    );
  });

  it('stores the queued events together after five minutes', async () => {
    jest.useFakeTimers();
    const db = databaseMock();
    const service = new OperationalLogs(db as unknown as PrismaService);
    service.onApplicationBootstrap();
    service.record('info', 'test.first', 'test');

    try {
      await jest.advanceTimersByTimeAsync(60_000);
      service.record('info', 'test.second', 'test');
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('test.second'),
      );

      await jest.advanceTimersByTimeAsync(239_999);
      expect(db.operationalLog.createMany).not.toHaveBeenCalled();
      expect(db.$queryRaw).not.toHaveBeenCalled();
      expect(db.$executeRaw).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      expect(db.operationalLog.createMany).toHaveBeenCalledTimes(1);
      expect(db.operationalLog.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ event: 'test.first' }),
          expect.objectContaining({ event: 'test.second' }),
          expect.objectContaining({ event: 'server.heartbeat' }),
          expect.objectContaining({ event: 'database.reachable' }),
        ]),
        skipDuplicates: true,
      });
    } finally {
      await service.beforeApplicationShutdown();
    }
  });

  it('retries failed writes at the next five-minute interval with the same IDs', async () => {
    jest.useFakeTimers();
    const db = databaseMock();
    db.operationalLog.createMany.mockRejectedValueOnce(
      new Error('private database connection'),
    );
    const service = new OperationalLogs(db as unknown as PrismaService);
    service.onApplicationBootstrap();
    service.record('info', 'test.event', 'test', { actorId: 7 });

    try {
      await jest.advanceTimersByTimeAsync(300_000);
      const firstWrite = db.operationalLog.createMany.mock.calls[0][0];
      expect(firstWrite.data[0]).toMatchObject({
        event: 'test.event',
        actorId: 7,
      });
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining('log_store.write_failed'),
      );
      expect(
        JSON.stringify(jest.mocked(console.error).mock.calls),
      ).not.toContain('private database connection');

      await jest.advanceTimersByTimeAsync(299_999);
      expect(db.operationalLog.createMany).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      const retry = db.operationalLog.createMany.mock.calls[1][0];
      expect(retry).toMatchObject({
        data: expect.arrayContaining([firstWrite.data[0]]),
        skipDuplicates: true,
      });
      expect(db.operationalLog.createMany).toHaveBeenCalledTimes(2);
      expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    } finally {
      await service.beforeApplicationShutdown();
    }
  });
});
