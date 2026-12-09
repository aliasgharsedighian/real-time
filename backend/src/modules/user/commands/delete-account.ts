import { OperationalLogs } from '../../../libs/operational-logs/operational-logs.service';
import { Controller, Delete, HttpCode, Injectable, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { User } from '@prisma/client';
import { routesV1 } from '../../../config/app.routes';
import { DocumentBearerAuth, DocumentEndpoint } from '../../../documentation/http';
import { lockChatAccounts } from '../../../gateway/chat/chat-access';
import { ChatGateway } from '../../../gateway/chat/gateway';
import { PrismaService } from '../../../libs/db/prisma/prisma.service';
import { GetUser } from '../../../libs/decorators';
import { JwtGuard } from '../../../libs/guard';
import { audit } from '../../admin/admin-write';

@Injectable()
export class DeleteAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly logs: OperationalLogs,
  ) {}

  async execute(userId: number, staffId?: number) {
    const { affected, accountChanged } = await this.prisma.$transaction(async (tx) => {
      await lockChatAccounts(tx, [userId]);
      // Match the ordering used by forwarding when locking multiple chats.
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT chat.id FROM "Chat" chat
        JOIN "ChatParticipant" membership ON membership."chatId" = chat.id
        WHERE membership."userId" = ${userId}
        ORDER BY chat.id FOR UPDATE OF chat
      `;
      const chats = await tx.chat.findMany({
        where: { id: { in: locked.map(({ id }) => id) }, savedOwnerId: null },
        select: {
          id: true,
          isGroup: true,
          channelVisibility: true,
          participants: {
            orderBy: { id: 'asc' },
            select: { id: true, userId: true, role: true },
          },
        },
      });
      const changed: { chatId: number; userIds: number[] }[] = [];
      for (const chat of chats) {
        // A group departure may have committed while we waited for its row lock.
        const member = chat.participants.find((p) => p.userId === userId);
        if (!member) continue;
        const remaining = chat.participants.filter((p) => p.userId !== userId);
        if (chat.isGroup) {
          if (member.role === 'OWNER') {
            const successor = (chat.channelVisibility && remaining.find((p) => p.role === 'ADMIN')) || remaining[0];
            if (successor) {
              await tx.chatParticipant.update({ where: { id: successor.id }, data: { role: 'OWNER' } });
            } else if (chat.channelVisibility) {
              await tx.chat.update({ where: { id: chat.id }, data: { inviteCode: null } });
            }
          }
          await tx.chatParticipant.delete({ where: { id: member.id } });
        }
        changed.push({ chatId: chat.id, userIds: remaining.map((p) => p.userId) });
      }
      const { count } = await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: {
          deletedAt: new Date(),
          email: null,
          phoneNumber: null,
          username: null,
          storageOverrideBytes: null,
          disabledAt: null,
          password: null,
          lastSeenAt: null,
          role: 'USER',
        },
      });
      await tx.profile.deleteMany({ where: { userId } });
      await tx.authSession.deleteMany({ where: { userId } });
      await tx.oTP.deleteMany({ where: { userId } });
      await tx.pushSubscription.deleteMany({ where: { userId } });
      await tx.userSubscription.updateMany({
        where: { userId, cancelledAt: null, replacedAt: null, endsAt: { gt: new Date() } },
        data: { cancelledAt: new Date() },
      });
      if (count && staffId !== undefined) await audit(tx, staffId, 'user.deleted', String(userId));
      return { affected: changed, accountChanged: count > 0 };
    }, { timeout: 30_000 });
    if (accountChanged)
      this.logs.record('info', 'account.deleted', 'users', { actorId: userId });
    this.gateway.accountDeleted(userId);
    for (const { chatId, userIds } of affected)
      this.gateway.notifyChatChanged(chatId, userIds);
  }
}

@ApiTags('Users')
@DocumentBearerAuth()
@UseGuards(JwtGuard)
@Controller(routesV1.version)
export class DeleteAccountController {
  constructor(private readonly deletion: DeleteAccountService) {}

  @Delete(routesV1.auth.deleteAccount)
  @HttpCode(204)
  @DocumentEndpoint('Delete the signed-in account, end its current subscription and preserve shared history', 204)
  async deleteAccount(@GetUser() user: User) {
    await this.deletion.execute(user.id);
  }
}
