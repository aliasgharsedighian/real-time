import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { lockChatAccounts } from '../../gateway/chat/chat-access';
import { ChatTypingService } from '../../gateway/chat/chat-typing.service';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { PresenceService } from '../presence/presence.service';

@Injectable()
export class UserBlocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly typing: ChatTypingService,
  ) {}

  async list(blockerId: number) {
    const blocks = await this.prisma.userBlock.findMany({
      where: { blockerId, blocked: { deletedAt: null } },
      orderBy: [{ createdAt: 'desc' }, { blockedId: 'asc' }],
      select: {
        blocked: {
          select: {
            id: true,
            username: true,
            profile: { select: { firstname: true, lastname: true, avatarId: true } },
          },
        },
      },
    });
    return { data: blocks.map(({ blocked }) => blocked), message: 'Blocked users loaded' };
  }

  async set(blockerId: number, blockedId: number, blocked: boolean) {
    if (blockerId === blockedId)
      throw new BadRequestException('You cannot block yourself.');
    const directChats = await this.prisma.$transaction(async (tx) => {
      await lockChatAccounts(tx, [blockerId, blockedId]);
      const key = { blockerId, blockedId };
      if (!blocked) {
        await tx.userBlock.deleteMany({ where: key });
        return [];
      }
      if (!(await tx.user.findUnique({
        where: { id: blockedId, deletedAt: null },
        select: { id: true },
      }))) throw new NotFoundException('User unavailable.');
      await tx.userBlock.upsert({
        where: { blockerId_blockedId: key },
        create: key,
        update: {},
      });
      return tx.chat.findMany({
        where: {
          isGroup: false,
          savedOwnerId: null,
          AND: [
            { participants: { some: { userId: blockerId } } },
            { participants: { some: { userId: blockedId } } },
          ],
        },
        select: { id: true },
      });
    });
    for (const { id } of directChats) this.typing.clearChat(id);
    await this.presence.refreshBlockPair(blockerId, blockedId);
    return { data: null, message: blocked ? 'User blocked' : 'User unblocked' };
  }
}
