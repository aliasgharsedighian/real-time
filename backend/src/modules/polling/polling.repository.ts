import { redactHiddenReferences, visibleMessages } from './message-visibility';
import { chatMemberUserSelect, chatUserSelect, messageMentions, messageReadStatuses, messageRelations } from './message-include';
import { messageAttachments } from '../files-upload/upload.policy';
import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { PaginatedQueryRequestDto } from './polling.request.dto';
import { chatRosterForViewer } from '../../gateway/chat/chat-access';

@Injectable()
export class PrsimaPollingRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getChatContentsById(
    chatId: number,
    userId: number,
    queryparams: PaginatedQueryRequestDto,
  ) {
    const page = queryparams?.page || 1;
    const limit = queryparams?.limit || 500;
    const skip = (+page - 1) * +limit;
    const chat = await this.prisma.message.findMany({
      where: {
        chatId,
        ...visibleMessages(userId),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        ...messageRelations,
        attachments: messageAttachments,
        sender: {
          select: chatUserSelect,
        },
        readStatuses: {
          where: {
            ...messageReadStatuses().where,
            userId: {
              not: userId,
            },
          },
        },
      },
    });

    const users = await this.prisma.chat.findUnique({
      where: {
        id: chatId,
      },
      include: {
        participants: {
          include: {
            user: {
              select: chatMemberUserSelect,
            },
          },
        },
      },
    });
    const unreadWhere = {
      chatId,
      ...visibleMessages(userId),
      kind: 'TEXT' as const,
      senderId: { not: userId },
      NOT: [
        {
          readStatuses: {
            some: {
              userId,
            },
          },
        },
      ],
    };
    const unreadCount = await this.prisma.message.count({ where: unreadWhere });
    const firstUnread =
      +page === 1 && unreadCount
        ? await this.prisma.message.findFirst({
            where: unreadWhere,
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true },
          })
        : null;
    const unreadOnPage = unreadCount && chat.length
      ? await this.prisma.message.findMany({
          where: { ...unreadWhere, id: { in: chat.map((message) => message.id) } },
          select: { id: true },
        })
      : [];
    const unreadIds = new Set(unreadOnPage.map(({ id }) => id));
    const messages = await redactHiddenReferences(this.prisma, chat.reverse(), userId);
    const roster = users && chatRosterForViewer(users, userId);

    return {
      unreadCount,
      firstUnreadId: firstUnread?.id ?? null,
      users: roster?.participants.filter((p) => p.userId !== userId),
      chat: users && { ...users, ...roster },
      chats: messages,
      unreadMessages: messages.filter(({ id }) => unreadIds.has(id)),
    };
  }

  async getChatIdUnreadMessage(chatId: number, userId: number) {
    const unreadMessages = await this.prisma.message.findMany({
      where: {
        chatId,
        ...visibleMessages(userId),
        kind: 'TEXT',
        senderId: {
          not: userId,
        },
        readStatuses: {
          none: {
            userId: userId,
          },
        },
      },
      include: {
        mentions: messageMentions,
        channelPost: messageRelations.channelPost,
        sender: {
          select: {
            id: true,
            username: true,
            deletedAt: true,
          },
        },
      },
    });

    return unreadMessages;
  }
}
