import { Prisma, type MessageReadStatus } from '@prisma/client';
import { visibleMessages, visibleMessageSql } from '../../modules/polling/message-visibility';
import { chatRosterForViewer, lockActiveAccount, messageVisibilityForSend, requireWritableChat } from './chat-access';
import { chatMemberUserSelect, chatUserSelect, messageInclude } from '../../modules/polling/message-include';
import { resolveGroupMentions } from '../../modules/polling/message-mentions';
import {
  maxAlbumPhotos,
  messageAttachments,
} from '../../modules/files-upload/upload.policy';
// src/chat/chat.service.ts
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../libs/db/prisma/prisma.service';

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  private async ensureSavedChat(userId: number) {
    const where = { savedOwnerId: userId };
    if (await this.prisma.chat.findUnique({ where, select: { id: true } }))
      return;

    await this.prisma.$transaction(async (tx) => {
      // Serialize first-time provisioning for this account across HTTP and sockets.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      if (await tx.chat.findUnique({ where, select: { id: true } })) return;
      if (!(await tx.user.findUnique({
        where: { id: userId, deletedAt: null },
        select: { id: true },
      }))) return;
      await tx.chat.create({
        data: {
          savedOwnerId: userId,
          name: 'Saved Messages',
          participants: { create: { userId } },
        },
      });
    });
  }

  async getAllUserChats(userId: number) {
    await this.ensureSavedChat(userId);
    const chats = await this.prisma.chat.findMany({
      where: {
        participants: {
          some: { userId, hidden: false },
        },
      },
      include: {
        participants: {
          include: {
            user: { select: chatMemberUserSelect },
          },
        },
        _count: {
          select: {
            messages: {
              where: {
                kind: 'TEXT',
                ...visibleMessages(userId),
                senderId: { not: userId },
                NOT: [
                  {
                    readStatuses: {
                      some: { userId },
                    },
                  },
                ],
              },
            },
          },
        },
        messages: {
          where: visibleMessages(userId),
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { attachments: messageAttachments, sender: { select: chatUserSelect }, channelPost: messageInclude.channelPost },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    const conversationIds = chats
      .filter((chat) => chat.savedOwnerId === null)
      .map((chat) => chat.id);
    const attention = new Map<
      number,
      {
        replies?: { count: number; messageId: number };
        mentions?: { count: number; messageId: number };
        reactions?: { count: number; messageId: number; reactionVersion: number };
      }
    >();
    if (conversationIds.length) {
      const rows = await this.prisma.$queryRaw<
        {
          chatId: number;
          kind: 'replies' | 'reactions' | 'mentions';
          count: number;
          messageId: number;
          reactionVersion: number;
        }[]
      >`
        WITH owned AS (
          SELECT m.id, m."chatId", m."createdAt", m."reactionVersion"
          FROM "Message" m
          WHERE m."senderId" = ${userId}
            AND ${visibleMessageSql(Prisma.sql`m.id`, userId)}
            AND m."chatId" = ANY(${conversationIds}::int[])
        ), pending AS (
          SELECT reply."chatId", 'replies' AS kind, reply.id AS "messageId",
                 reply."createdAt", 0 AS "reactionVersion"
          FROM owned
          JOIN "Message" reply
            ON reply."replyToId" = owned.id AND reply."chatId" = owned."chatId"
          JOIN "Chat" group_chat ON group_chat.id = owned."chatId" AND group_chat."isGroup"
          WHERE reply.kind = 'TEXT' AND reply."senderId" <> ${userId}
            AND ${visibleMessageSql(Prisma.sql`reply.id`, userId)}
            AND NOT EXISTS (
              SELECT 1 FROM "MessageReadStatus" receipt
              WHERE receipt."messageId" = reply.id AND receipt."userId" = ${userId}
            )
          UNION ALL
          SELECT DISTINCT m."chatId", 'mentions', m.id, m."createdAt", 0
          FROM "MessageMention" mention
          JOIN "Message" m ON m.id = mention."messageId"
          JOIN "User" recipient ON recipient.id = mention."userId"
          WHERE mention."userId" = ${userId} AND mention.unread
            AND recipient."deletedAt" IS NULL AND recipient."disabledAt" IS NULL
            AND m."chatId" = ANY(${conversationIds}::int[])
            AND ${visibleMessageSql(Prisma.sql`m.id`, userId)}
          UNION ALL
          SELECT owned."chatId", 'reactions', owned.id, owned."createdAt", owned."reactionVersion"
          FROM owned
          WHERE EXISTS (
            SELECT 1 FROM "MessageReaction" reaction
            WHERE reaction."messageId" = owned.id
              AND reaction."userId" <> ${userId} AND reaction.unread
          )
        )
        SELECT DISTINCT ON ("chatId", kind)
               "chatId", kind, COUNT(*) OVER (PARTITION BY "chatId", kind)::int AS count,
               "messageId", "reactionVersion"
        FROM pending
        ORDER BY "chatId", kind, "createdAt", "messageId"
      `;
      for (const { chatId, kind, count, messageId, reactionVersion } of rows) {
        const summary = attention.get(chatId) ?? {};
        if (kind === 'replies') summary.replies = { count, messageId };
        else if (kind === 'mentions') summary.mentions = { count, messageId };
        else summary.reactions = { count, messageId, reactionVersion };
        attention.set(chatId, summary);
      }
    }
    const pins = await this.prisma.chatPin.findMany({
      where: { participant: { userId, hidden: false } },
      select: { participantId: true, pinnedAt: true },
    });
    const pinByMembership = new Map(pins.map(({ participantId, pinnedAt }) => [participantId, pinnedAt]));
    return chats.map((chat) => {
      const membership = chat.participants.find((p) => p.userId === userId);
      const roster = chatRosterForViewer(chat, userId);
      return {
        attention: attention.get(chat.id) ?? {},
        ...chat,
        ...roster,
        muted: membership?.muted ?? false,
        pinnedAt: membership ? pinByMembership.get(membership.id) ?? null : null,
        myRole: membership?.role,
        participants: roster.participants.filter((p) => p.userId !== userId),
      };
    });
  }

  async ensureParticipant(
    chatId: number,
    userId: number,
    db: Pick<Prisma.TransactionClient, 'chatParticipant'> = this.prisma,
  ): Promise<boolean> {
    const participant = await db.chatParticipant.findFirst({
      where: { chatId, userId, user: { deletedAt: null } },
      select: { id: true },
    });
    return !!participant;
  }

  async createMessage(
    chatId: number,
    senderId: number,
    content: string,
    attachment?: string | string[],
    replyToId?: number,
    replyToPhotoId?: string,
    animationId?: string,
  ) {
    if (animationId !== undefined) {
      if (content !== '' || attachment !== undefined)
        throw new BadRequestException('An animation must be sent on its own.');
      switch (animationId) {
        case 'sample-sticker':
          content = 'Sticker';
          break;
        case 'sample-gif':
          content = 'GIF';
          break;
        default:
          throw new BadRequestException('Unknown chat animation.');
      }
    }
    const attachmentIds =
      attachment === undefined
        ? []
        : Array.isArray(attachment)
          ? attachment
          : [attachment];
    if (
      (attachment !== undefined && !attachmentIds.length) ||
      attachmentIds.length > maxAlbumPhotos ||
      new Set(attachmentIds).size !== attachmentIds.length ||
      attachmentIds.some(
        (id) => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id),
      )
    )
      throw new BadRequestException('Invalid attachments.');
    if (
      typeof content !== 'string' ||
      content.length > 10000 ||
      (!content.trim() && !attachmentIds.length)
    )
      throw new BadRequestException(
        'A message needs text or an attachment (maximum 10000 characters).',
      );
    return this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, senderId);
      await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR UPDATE`;
      const chat = await requireWritableChat(tx, chatId, senderId);
      const hiddenFor = await messageVisibilityForSend(tx, chatId, senderId);
      if (
        replyToId !== undefined &&
        (!Number.isSafeInteger(replyToId) ||
          replyToId <= 0 ||
          !(await tx.message.findFirst({
            where: { id: replyToId, chatId, kind: 'TEXT', ...visibleMessages(senderId) },
          })))
      )
        throw new BadRequestException('Reply message unavailable.');
      if (
        replyToPhotoId !== undefined &&
        (replyToId === undefined ||
          typeof replyToPhotoId !== 'string' ||
          !(await tx.uploadFile.findFirst({
            where: { id: replyToPhotoId, messageId: replyToId, kind: 'IMAGE', expiredAt: null },
            select: { id: true },
          })))
      )
        throw new BadRequestException('Reply photo unavailable.');
      const mentions = await resolveGroupMentions(tx, chatId, senderId, content);
      const message = await tx.message.create({
        data: {
          content, animationId, chatId, senderId, replyToId, replyToPhotoId, hiddenFor,
          channelViewCount: chat.channelVisibility ? 0 : null,
          mentions: mentions.length ? { createMany: { data: mentions } } : undefined,
        },
      });
      const draftCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
      for (const [position, id] of attachmentIds.entries()) {
        const claimed = await tx.uploadFile.updateMany({
          where: {
            id,
            ...(attachmentIds.length > 1 ? { kind: 'IMAGE' } : {}),
            ownerId: senderId,
            chatId,
            messageId: null,
            groupAvatar: null,
            expiredAt: null,
            createdAt: { gte: draftCutoff },
          },
          data: { messageId: message.id, position },
        });
        if (claimed.count !== 1)
          throw new BadRequestException(
            'Attachment expired, already sent or unavailable.',
          );
      }
      return tx.message.findUniqueOrThrow({
        where: { id: message.id },
        include: messageInclude,
      });
    });
  }

  private async lockReadMembership(
    tx: Prisma.TransactionClient,
    userId: number,
    chatId: number,
  ) {
    // Serialize reads with departures and message deletion.
    await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR UPDATE`;
    const membership = await tx.chatParticipant.findUnique({
      where: { userId_chatId: { userId, chatId } },
      select: { chat: { select: { channelVisibility: true } } },
    });
    if (!membership) throw new ForbiddenException('Conversation unavailable.');
    return !!membership.chat.channelVisibility;
  }

  async syncChannelViews(userId: number, chatId: number, messageIds: number[], seenMessageIds: number[]) {
    const seen = new Set(seenMessageIds);
    const ids = [...new Set([...messageIds, ...seen])];

    const loadCounts = async (db: Prisma.TransactionClient) => {
      const chat = await db.chat.findUnique({
        where: {
          id: chatId,
          participants: { some: { userId, user: { deletedAt: null, disabledAt: null } } },
        },
        select: {
          messages: {
            where: {
              id: { in: ids },
              kind: 'TEXT',
              ...visibleMessages(userId),
              OR: [{ channelViewCount: { not: null } }, { channelPostId: { not: null } }],
            },
            select: {
              id: true,
              channelPostId: true,
              channelViewCount: true,
              channelPost: messageInclude.channelPost,
            },
          },
        },
      });
      if (!chat) throw new ForbiddenException('Conversation unavailable.');
      const totals = new Map<number, number>();
      const seenPosts = new Set<number>();
      for (const message of chat.messages) {
        const postId = message.channelPostId ?? message.id;
        const count = message.channelPost?.channelViewCount ?? message.channelViewCount;
        if (count === null) continue;
        totals.set(postId, count);
        if (seen.has(message.id)) seenPosts.add(postId);
      }
      return { totals, seenPosts };
    };
    const toResponse = (totals: Map<number, number>) =>
      [...totals].map(([postId, viewCount]) => ({ postId, viewCount }));

    if (!seen.size) return toResponse((await loadCounts(this.prisma)).totals);
    return this.prisma.$transaction(async (tx) => {
      // Share the chat lock with other viewers and serialize with membership changes.
      await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR SHARE`;
      const { totals, seenPosts } = await loadCounts(tx);
      if (!seenPosts.size) return toResponse(totals);
      // Take origin locks in a consistent order, including across different forwarded copies.
      const posts = await tx.$queryRaw<{ postId: number; viewCount: number }[]>`
        SELECT id AS "postId", "channelViewCount" AS "viewCount"
        FROM "Message"
        WHERE id IN (${Prisma.join([...seenPosts])}) AND "channelViewCount" IS NOT NULL
        ORDER BY id FOR NO KEY UPDATE
      `;
      for (const postId of seenPosts) totals.delete(postId);
      if (!posts.length) return toResponse(totals);
      const changed = await tx.$queryRaw<{ postId: number; viewCount: number }[]>`
        WITH new_views AS (
          INSERT INTO "ChannelPostView" ("postId", "userId")
          SELECT id, ${userId} FROM "Message" WHERE id IN (${Prisma.join(posts.map(({ postId }) => postId))})
          ON CONFLICT ("postId", "userId") DO NOTHING
          RETURNING "postId"
        )
        UPDATE "Message" post
        SET "channelViewCount" = post."channelViewCount" + 1
        FROM new_views
        WHERE post.id = new_views."postId"
        RETURNING post.id AS "postId", post."channelViewCount" AS "viewCount"
      `;
      for (const { postId, viewCount } of [...posts, ...changed]) totals.set(postId, viewCount);
      return toResponse(totals);
    });
  }

  async markMessagesReadThrough(
    userId: number,
    chatId: number,
    throughMessageId: number,
  ) {
    if (
      !Number.isSafeInteger(throughMessageId) ||
      throughMessageId <= 0 ||
      throughMessageId > 2147483647
    )
      throw new BadRequestException('Invalid message ID');
    return this.prisma.$transaction(async (tx) => {
      const personal = await this.lockReadMembership(tx, userId, chatId);
      const anchor = await tx.message.findFirst({
        where: { id: throughMessageId, chatId, ...visibleMessages(userId) },
        select: { id: true },
      });
      if (!anchor)
        throw new BadRequestException('Message not in conversation.');
      const receipts = await tx.$queryRaw<MessageReadStatus[]>`
        INSERT INTO "MessageReadStatus" ("messageId", "userId")
        SELECT m.id, ${userId}
        FROM "Message" m
        JOIN "Message" anchor ON anchor.id = ${anchor.id}
        WHERE m."chatId" = ${chatId}
          AND m."kind" = 'TEXT'
          AND m."senderId" <> ${userId}
          AND ${visibleMessageSql(Prisma.sql`m.id`, userId)}
          AND (m."createdAt", m.id) <= (anchor."createdAt", anchor.id)
          AND NOT EXISTS (
            SELECT 1 FROM "MessageReadStatus" r
            WHERE r."messageId" = m.id AND r."userId" = ${userId}
          )
        ON CONFLICT ("messageId", "userId") DO NOTHING
        RETURNING *
      `;
      const unreadCount = await tx.message.count({
        where: {
          chatId,
          kind: 'TEXT',
          ...visibleMessages(userId),
          senderId: { not: userId },
          readStatuses: { none: { userId } },
        },
      });
      return { receipts, unreadCount, personal };
    });
  }

  async markMessagesRead(userId: number, messageIds: number[], chatId: number) {
    if (
      !Array.isArray(messageIds) ||
      messageIds.length > 1000 ||
      messageIds.some(
        (id) => !Number.isSafeInteger(id) || id <= 0 || id > 2147483647,
      )
    )
      throw new BadRequestException('Invalid message IDs');
    return this.prisma.$transaction(async (tx) => {
      const personal = await this.lockReadMembership(tx, userId, chatId);
      const allowed = await tx.message.findMany({
        where: {
          id: { in: messageIds },
          chatId,
          kind: 'TEXT',
          ...visibleMessages(userId),
          senderId: { not: userId },
        },
        select: { id: true },
      });
      const now = new Date();
      await tx.messageReadStatus.createMany({
        data: allowed.map(({ id: messageId }) => ({
          messageId,
          userId,
          readAt: now,
        })),
        skipDuplicates: true,
      });
      // First read time is immutable, including concurrent/repeated acknowledgements.
      const receipts = await tx.messageReadStatus.findMany({
        where: { userId, messageId: { in: allowed.map((m) => m.id) } },
        orderBy: { messageId: 'asc' },
      });
      return { receipts, personal };
    });
  }
}
