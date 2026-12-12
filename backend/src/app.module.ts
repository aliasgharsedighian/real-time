import { FilesUploadModule } from './modules/files-upload/files-upload.module';
import { ChatModule } from './gateway/chat/chat.module';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './libs/db/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { PollingModule } from './modules/polling/polling.module';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { UserModule } from './modules/user/user.module';
import { OperationalLogsModule } from './libs/operational-logs/operational-logs.module';
import { AdminModule } from './modules/admin/admin.module';
import { ChatAnimationsController } from './modules/chat-animations/chat-animations.controller';
import { ChatAnimationsService } from './modules/chat-animations/chat-animations.service';
import { HealthController } from './health.controller';

const modules = [AuthModule, PollingModule, UserModule];

const prismaModule = [PrismaModule];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // So it's available everywhere
      envFilePath: '.env',
      validate: validateEnv,
    }),
    //this is for rate limit
    ThrottlerModule.forRoot([{ limit: 100, ttl: 2 * 60 * 1000 }]), //2 minutes
    // Modules
    OperationalLogsModule,
    AdminModule,
    ...modules,
    FilesUploadModule,
    ChatModule,
    ...prismaModule,
  ],
  controllers: [ChatAnimationsController, HealthController],
  providers: [
    ChatAnimationsService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
