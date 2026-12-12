import { Module } from '@nestjs/common';
import { ChatModule } from '../../gateway/chat/chat.module';
import { AuthModule } from '../auth/auth.module';
import { PresenceModule } from '../presence/presence.module';
import { UserModule } from '../user/user.module';
import { FilesUploadModule } from '../files-upload/files-upload.module';
import { AdminAccess } from './admin-access';
import { AdminController, SupportTicketController } from './admin.controller';
import { AdminOperations } from './admin-operations.service';
import { AdminStaffService } from './admin-staff.service';
import { AdminSubscriptions } from './admin-subscriptions.service';
import { AdminUsers } from './admin-users.service';
import { SupportTicketsService } from './support-tickets.service';
import { AdminAnimationsController } from './admin-animations.controller';

@Module({
  imports: [AuthModule, ChatModule, PresenceModule, UserModule, FilesUploadModule],
  controllers: [AdminController, SupportTicketController, AdminAnimationsController],
  providers: [
    AdminAccess,
    AdminOperations,
    AdminStaffService,
    AdminSubscriptions,
    AdminUsers,
    SupportTicketsService,
  ],
})
export class AdminModule {}
