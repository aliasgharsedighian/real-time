import {
  operationalErrorCode,
  OperationalLogs,
} from '../../libs/operational-logs/operational-logs.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { cp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { lockActiveAccount, lockChatAccounts, messageVisibilityForSend, requireActiveConversation, requireChannelPublisher, requireUnblockedDirectChat, requireWritableChat } from '../../gateway/chat/chat-access';
import { ChatGateway } from '../../gateway/chat/gateway';
import { uploadRoot } from '../files-upload/upload.policy';
import { DeletionScope } from './message-actions.dto';
import { redactHiddenReferences, visibleMessages } from './message-visibility';
import { messageInclude, messageMentions, messageReadStatuses, reactionSelect } from './message-include';
import { resolveGroupMentions } from './message-mentions';
import { requireUploadSpace } from '../admin/entitlements';

@Injectable()
export class MessageActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly logs: OperationalLogs,
  ) {}
  private async member(
    tx: Prisma.TransactionClient,
    chatId: number,
    userId: number,
  ) {
    await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR UPDATE`;
    const chat = await tx.chat.findUnique({
      where: { id: chatId },
      include: { participants: { omit: { hidden: false } } },
    });
    const member = chat?.participants.find((p) => p.userId === userId);
    if (!member || !chat)
      throw new NotFoundException('Conversation unavailable.');
    return { chat, member, users: chat.participants.map((p) => p.userId) };
  }
  private async removeFiles(keys: string[]) {
    await Promise.all(
      keys.map((key) =>
        rm(join(uploadRoot(), key), { force: true }).catch((error: unknown) => {
          this.logs.record('error', 'media.unlink_failed', 'media', {
            errorCode: operationalErrorCode(error),
          });
        }),
      ),
    );
  }

  async pinnedMessages(chatId: number, userId: number) {
    const data = await this.prisma.$transaction(async (tx) => {
      await this.member(tx, chatId, userId);
      return tx.message.findMany({
        where: { chatId, ...visibleMessages(userId), pinnedAt: { not: null } },
        orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          content: true,
          createdAt: true,
          sender: messageInclude.sender,
          attachments: messageInclude.attachments,
        },
      });
    });
    return { data, message: 'Pinned messages loaded' };
  }

  async setPin(
    chatId: number,
    userId: number,
    messageId: number,
    pinned: boolean,
  ) {
    const { users, changed } = await this.prisma.$transaction(async (tx) => {
      const { users } = await this.member(tx, chatId, userId);
      await requireWritableChat(tx, chatId, userId);
      const message = await tx.message.findFirst({
        where: { id: messageId, chatId, ...visibleMessages(userId), kind: 'TEXT' },
        select: { pinnedAt: true },
      });
      if (!message) throw new NotFoundException('Message unavailable.');
      const changed = Boolean(message.pinnedAt) !== pinned;
      if (changed)
        await tx.message.update({
          where: { id: messageId },
          data: { pinnedAt: pinned ? new Date() : null },
        });
      return { users, changed };
    });
    if (changed) this.gateway.pinsChanged(chatId, users);
    return {
      data: null,
      message: pinned ? 'Message pinned' : 'Message unpinned',
    };
  }

  async setReaction(
    chatId: number,
    userId: number,
    messageId: number,
    emoji: string | null,
  ) {
    const { users, ownerId, data } = await this.prisma.$transaction(async (tx) => {
      await lockChatAccounts(tx, [userId]);
      const { chat, users } = await this.member(tx, chatId, userId);
      await requireActiveConversation(tx, chatId, userId);
      await requireUnblockedDirectChat(tx, chat, chatId, userId);
      const message = await tx.message.findFirst({
        where: {
          id: messageId,
          chatId,
          ...visibleMessages(userId),
          kind: { in: ['TEXT', 'GROUP_PHOTO_CHANGED'] },
        },
        select: { senderId: true },
      });
      if (!message) throw new NotFoundException('Message unavailable.');

      const ownerId =
        chat.savedOwnerId === null &&
        message.senderId !== userId &&
        users.includes(message.senderId)
          ? message.senderId
          : undefined;

      if (emoji === null) {
        await tx.messageReaction.deleteMany({ where: { messageId, userId } });
      } else {
        const where = { messageId_userId: { messageId, userId } };
        const unread = ownerId !== undefined;
        const previous = await tx.messageReaction.findUnique({
          where,
          select: { emoji: true },
        });
        if (previous?.emoji !== emoji)
          await tx.messageReaction.upsert({
            where,
            create: { messageId, userId, emoji, unread },
            update: { emoji, unread },
          });
      }
      const state = await tx.message.update({
        where: { id: messageId },
        data: { reactionVersion: { increment: 1 } },
        select: {
          reactionVersion: true,
          reactions: { select: reactionSelect, orderBy: { userId: 'asc' } },
        },
      });
      const hidden = await tx.messageVisibility.findMany({ where: { messageId }, select: { userId: true } });
      const excluded = new Set(hidden.map((row) => row.userId));
      return {
        users: users.filter((id) => !excluded.has(id)),
        ownerId: ownerId !== undefined && !excluded.has(ownerId) ? ownerId : undefined,
        data: { chatId, messageId, ...state },
      };
    });
    this.gateway.reactionsChanged(users, data);
    if (ownerId !== undefined) this.gateway.inboxChanged(chatId, ownerId);
    return { data, message: 'Reaction updated' };
  }

  async readReactions(
    chatId: number,
    userId: number,
    messageId: number,
    reactionVersion: number,
  ) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const { chat } = await this.member(tx, chatId, userId);
      const message = await tx.message.findFirst({
        where: { id: messageId, chatId, ...visibleMessages(userId), senderId: userId },
        select: { reactionVersion: true },
      });
      if (chat.savedOwnerId !== null || !message)
        throw new NotFoundException('Message activity unavailable.');
      if (message.reactionVersion !== reactionVersion) return false;
      const { count } = await tx.messageReaction.updateMany({
        where: { messageId, userId: { not: userId }, unread: true },
        data: { unread: false },
      });
      return count > 0;
    });
    if (changed) this.gateway.inboxChanged(chatId, userId);
    return { data: null, message: 'Reactions read' };
  }

  async readMentions(chatId: number, userId: number, messageId: number) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const { chat } = await this.member(tx, chatId, userId);
      const message = await tx.message.findFirst({
        where: { id: messageId, chatId, ...visibleMessages(userId) },
        select: { id: true },
      });
      if (!chat.isGroup || !message)
        throw new NotFoundException('Message activity unavailable.');
      const { count } = await tx.messageMention.updateMany({
        where: { messageId, userId, unread: true },
        data: { unread: false },
      });
      return count > 0;
    });
    if (changed) this.gateway.inboxChanged(chatId, userId);
    return { data: null, message: 'Mentions read' };
  }

  async readers(chatId: number, userId: number, messageId: number) {
    const readers = await this.prisma.$transaction(async (tx) => {
      const { chat } = await this.member(tx, chatId, userId);
      if (chat.channelVisibility) throw new NotFoundException('Message readers unavailable.');
      const message = await tx.message.findFirst({
        where: { id: messageId, chatId, ...visibleMessages(userId), senderId: userId, kind: 'TEXT' },
        select: { id: true },
      });
      if (!message) throw new NotFoundException('Message unavailable.');
      return tx.messageReadStatus.findMany({
        where: { messageId, userId: { not: userId } },
        select: {
          messageId: true,
          userId: true,
          readAt: true,
          user: {
            select: {
              id: true,
              username: true,
              deletedAt: true,
              profile: {
                select: { firstname: true, lastname: true, avatarId: true },
              },
            },
          },
        },
        orderBy: [{ readAt: 'asc' }, { userId: 'asc' }],
      });
    });
    return { data: readers, message: 'Message readers loaded' };
  }

  async sync(chatId: number, userId: number, ids: number[]) {
    const messages = await this.prisma.$transaction(async (tx) => {
      await this.member(tx, chatId, userId);
      return tx.message.findMany({
        where: { chatId, id: { in: ids }, ...visibleMessages(userId) },
        include: { ...messageInclude, readStatuses: messageReadStatuses(userId) },
      });
    });
    return { data: await redactHiddenReferences(this.prisma, messages, userId), message: 'Messages synchronized' };
  }
  async deleteChat(chatId: number, userId: number, scope: DeletionScope) {
    if (scope === DeletionScope.Me) {
      await this.prisma.$transaction(async (tx) => {
        const { chat, member } = await this.member(tx, chatId, userId);
        if (chat.savedOwnerId !== null)
          throw new ForbiddenException('Delete individual saved messages instead.');
        await tx.$executeRaw`
          INSERT INTO "MessageVisibility" ("messageId", "userId")
          SELECT id, ${userId} FROM "Message" WHERE "chatId" = ${chatId}
          ON CONFLICT DO NOTHING
        `;
        await tx.chatParticipant.update({
          where: { id: member.id },
          data: { hidden: true },
        });
        await tx.chatPin.deleteMany({ where: { participantId: member.id } });
      });
      this.gateway.chatHidden(chatId, userId);
      return { data: null, message: 'Conversation deleted for you' };
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const { chat, member, users } = await this.member(tx, chatId, userId);
      if (chat.savedOwnerId !== null)
        throw new ForbiddenException('Delete individual saved messages instead.');
      if (chat.isGroup && member.role !== 'OWNER')
        throw new ForbiddenException(
          'Only the group owner can delete the group.',
        );
      const files = await tx.uploadFile.findMany({
        where: { chatId },
        select: { storageKey: true },
      });
      await tx.chat.update({ where: { id: chatId }, data: { avatarId: null } });
      await tx.uploadFile.deleteMany({ where: { chatId } });
      await tx.message.deleteMany({ where: { chatId } });
      await tx.chatParticipant.deleteMany({ where: { chatId } });
      await tx.chat.delete({ where: { id: chatId } });
      return { users, keys: files.map((f) => f.storageKey) };
    });
    this.logs.record('info', 'chat.deleted_for_everyone', 'chat', {
      actorId: userId,
      chatId,
    });
    this.gateway.chatDeleted(chatId, result.users);
    await this.removeFiles(result.keys);
    return { data: null, message: 'Conversation permanently deleted' };
  }
  async mute(chatId: number, userId: number, muted: boolean) {
    await this.prisma.$transaction(async (tx) => {
      await this.member(tx, chatId, userId);
      await tx.chatParticipant.update({
        where: { userId_chatId: { userId, chatId } },
        data: { muted },
      });
    });
    this.gateway.notifyChatChanged(chatId, [userId]);
    return { data: { muted }, message: 'Notifications updated' };
  }
  async setChatPin(chatId: number, userId: number, pinned: boolean) {
    const changed = await this.prisma.$transaction(async (tx) => {
      const { member } = await this.member(tx, chatId, userId);
      if (member.hidden) throw new NotFoundException('Conversation unavailable.');

      if (pinned) {
        const result = await tx.chatPin.createMany({
          data: { participantId: member.id },
          skipDuplicates: true,
        });
        return result.count > 0;
      }
      const result = await tx.chatPin.deleteMany({ where: { participantId: member.id } });
      return result.count > 0;
    });
    if (changed) this.gateway.inboxChanged(chatId, userId);
    return { data: null, message: pinned ? 'Chat pinned' : 'Chat unpinned' };
  }
  async edit(
    chatId: number,
    userId: number,
    messageId: number,
    content: string,
  ) {
    const { message, users, newlyMentioned } = await this.prisma.$transaction(async (tx) => {
      const { chat, users } = await this.member(tx, chatId, userId);
      await requireWritableChat(tx, chatId, userId);
      const old = await tx.message.findFirst({
        where: { id: messageId, chatId, ...visibleMessages(userId), kind: 'TEXT', senderId: userId },
        include: { attachments: true, mentions: { select: { ...messageMentions.select, unread: true } } },
      });
      if (!old)
        throw new ForbiddenException('You can only edit your own messages.');
      if (old.animationId || old.customAnimationId)
        throw new ForbiddenException('Animation messages cannot be edited.');
      if (!content.trim() && !old.attachments.length)
        throw new BadRequestException('Message cannot be empty.');
      const mentions = chat.isGroup
        ? await resolveGroupMentions(tx, chatId, userId, content, old.mentions)
        : [];
      const oldTokens = new Set(old.mentions.map(({ token }) => token));
      const oldRecipients = new Set(old.mentions.map(({ userId }) => userId));
      const pendingRecipients = new Set(old.mentions.filter(({ unread }) => unread).map(({ userId }) => userId));
      const added = mentions
        .filter(({ token }) => !oldTokens.has(token))
        .map((mention) => ({
          ...mention,
          unread: !oldRecipients.has(mention.userId) || pendingRecipients.has(mention.userId),
        }));
      const message = await tx.message.update({
        where: { id: messageId },
        data: {
          content,
          editedAt: new Date(),
          mentions: old.mentions.length || added.length ? {
            deleteMany: { token: { notIn: mentions.map(({ token }) => token) } },
            createMany: added.length ? { data: added } : undefined,
          } : undefined,
        },
        include: messageInclude,
      });
      return {
        message,
        users,
        newlyMentioned: added.map(({ userId }) => userId).filter((id) => !oldRecipients.has(id)),
      };
    });
    await this.gateway.messageEdited(message, users, newlyMentioned);
    const [data] = await redactHiddenReferences(this.prisma, [message], userId);
    return { data, message: 'Message edited' };
  }
  async deleteMessages(
    chatId: number,
    userId: number,
    ids: number[],
    scope: DeletionScope,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const { chat, member, users } = await this.member(tx, chatId, userId);
      const where = { chatId, id: { in: ids }, kind: 'TEXT' as const };
      const messages = await tx.message.findMany({
        where,
        select: { id: true, senderId: true, attachments: { select: { storageKey: true } } },
      });
      if (messages.length !== new Set(ids).size)
        throw new NotFoundException('Message unavailable.');
      if (scope === DeletionScope.Me && chat.savedOwnerId === null) {
        await tx.messageVisibility.createMany({
          data: messages.map(({ id: messageId }) => ({ messageId, userId })),
          skipDuplicates: true,
        });
        return { users: [userId], keys: [], personal: true };
      }
      requireChannelPublisher(chat, member.role);
      if (chat.isGroup && member.role !== 'OWNER' &&
          messages.some((message) => message.senderId !== userId))
        throw new ForbiddenException('Only the group owner can delete other members’ messages for everyone.');
      await tx.uploadFile.deleteMany({
        where: { messageId: { in: ids }, chatId },
      });
      await tx.message.deleteMany({ where });
      return {
        users,
        keys: messages.flatMap((message) => message.attachments.map((file) => file.storageKey)),
        personal: false,
      };
    });
    this.gateway.messagesChanged(chatId, result.users, 'message:deleted', {
      chatId,
      messageIds: ids,
    });
    await this.removeFiles(result.keys);
    return { data: null, message: result.personal ? 'Messages deleted for you' : 'Messages permanently deleted' };
  }
  async forward(
    chatId: number,
    userId: number,
    ids: number[],
    targetChatId: number,
    photoId?: string,
  ) {
    if (photoId !== undefined && ids.length !== 1)
      throw new BadRequestException('Select one source message to forward a photo.');
    const copied: string[] = [];
    let committed = false;
    try {
      const messages = await this.prisma.$transaction(
        async (tx) => {
          // Reuse the upload account lock and acquire it before the chat locks.
          await lockActiveAccount(tx, userId);
          const chatIds = [...new Set([chatId, targetChatId])].sort(
            (a, b) => a - b,
          );
          let saving = false;
          for (const id of chatIds) {
            const { chat } = await this.member(tx, id, userId);
            if (id === targetChatId) saving = chat.savedOwnerId === userId;
          }
          const target = await requireWritableChat(tx, targetChatId, userId);
          const hiddenFor = await messageVisibilityForSend(tx, targetChatId, userId);
          const source = await tx.message.findMany({
            where: { chatId, id: { in: ids }, kind: 'TEXT', ...visibleMessages(userId) },
            orderBy: { id: 'asc' },
            include: { attachments: true },
          });
          if (source.length !== new Set(ids).size)
            throw new NotFoundException('Message unavailable.');
          const selection = source.map((message) => ({
            message,
            files: photoId === undefined ? message.attachments
              : message.attachments.filter((file) => file.id === photoId && file.kind === 'IMAGE' && !file.expiredAt),
          }));
          if (photoId !== undefined && selection[0].files.length === 0)
            throw new NotFoundException('Photo unavailable.');
          const bytes = selection.reduce(
            (total, { files }) => total + files.reduce((subtotal, file) => subtotal + (file.expiredAt ? 0 : file.size), 0), 0,
          );
          if (bytes > 0) await requireUploadSpace(tx, userId, bytes);
          const result: Awaited<
            ReturnType<
              typeof tx.message.findUniqueOrThrow<{
                where: { id: number };
                include: typeof messageInclude;
              }>
            >
          >[] = [];
          for (const { message, files } of selection) {
            const channelPostId = message.channelPostId ?? (message.channelViewCount !== null ? message.id : null);
            const forwarded = await tx.message.create({
              data: {
                chatId: targetChatId,
                senderId: userId,
                content: photoId === undefined ? message.content : '',
                animationId: photoId === undefined ? message.animationId : null,
                customAnimationId: photoId === undefined ? message.customAnimationId : null,
                forwarded: true,
                savedFromId: saving ? message.id : null,
                channelPostId,
                channelViewCount: target.channelVisibility && channelPostId === null ? 0 : null,
                forwardedFromId: message.forwarded
                  ? message.forwardedFromId
                  : message.senderId,
                hiddenFor,
              },
            });
            for (const file of files) {
              const storageKey = `media/${randomUUID()}${extname(file.storageKey)}`;
              if (!file.expiredAt) {
                copied.push(storageKey);
                await cp(
                  join(uploadRoot(), file.storageKey),
                  join(uploadRoot(), storageKey),
                );
              }
              await tx.uploadFile.create({
                data: {
                  storageKey,
                  kind: file.kind,
                  mimeType: file.mimeType,
                  size: file.size,
                  width: file.width,
                  height: file.height,
                  duration: file.duration,
                  title: file.title,
                  artist: file.artist,
                  position: file.position,
                  expiredAt: file.expiredAt,
                  ownerId: userId,
                  chatId: targetChatId,
                  messageId: forwarded.id,
                },
              });
            }
            result.push(
              await tx.message.findUniqueOrThrow({
                where: { id: forwarded.id },
                include: messageInclude,
              }),
            );
          }
          return result;
        },
        { timeout: 60000 },
      );
      committed = true;
      for (const message of messages) this.gateway.broadcast(message);
      return { data: messages, message: 'Messages forwarded' };
    } finally {
      if (!committed) await this.removeFiles(copied);
    }
  }
}
