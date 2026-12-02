import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PrismaModule } from '../db/prisma/prisma.module';
import {
  OperationalHttpExceptionFilter,
  OperationalHttpMiddleware,
} from './operational-http';
import { OperationalLogs } from './operational-logs.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [
    OperationalLogs,
    { provide: APP_FILTER, useClass: OperationalHttpExceptionFilter },
  ],
  exports: [OperationalLogs],
})
export class OperationalLogsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(OperationalHttpMiddleware).forRoutes('api/v1/{*path}');
  }
}
