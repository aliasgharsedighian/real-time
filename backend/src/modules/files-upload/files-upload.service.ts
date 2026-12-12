import {
  operationalErrorCode,
  OperationalLogs,
} from '../../libs/operational-logs/operational-logs.service';
import { messageInclude } from '../polling/message-include';
import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma, type Chat } from '@prisma/client';
import { lockActiveAccount, lockChatAccounts, requireWritableChat } from '../../gateway/chat/chat-access';
import { ChatGateway } from '../../gateway/chat/gateway';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { MediaProcessorService } from './media-processor.service';
import { activeSubscription, effectiveEntitlement, requireUploadSpace, storageUsage } from '../admin/entitlements';
import {
  fileSelect,
  uploadRoot,
  validateDocumentFormat,
  validateUploadFormat,
  validateUploadSize,
} from './upload.policy';

@Injectable()
export class FilesUploadService implements OnModuleInit, OnModuleDestroy {
  private active = 0;
  private timer?: NodeJS.Timeout;
  private cleaning = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: MediaProcessorService,
    private readonly gateway: ChatGateway,
    private readonly logs: OperationalLogs,
  ) {}
  async onModuleInit() {
    try {
      await mkdir(join(uploadRoot(), 'media'), { recursive: true });
      await mkdir(join(uploadRoot(), 'tmp'), { recursive: true });
    } catch (error) {
      this.mediaFailure('media.storage_init_failed', error);
      throw error;
    }
    this.logs.record('info', 'media.storage_initialized', 'media');
    const cleanup = () => {
      void this.cleanup().catch((error: unknown) =>
        this.mediaFailure('media.cleanup_failed', error),
      );
    };
    this.timer = setInterval(cleanup, 60 * 60 * 1000);
    this.timer.unref();
    cleanup();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private mediaFailure(event: string, error: unknown) {
    this.logs.record('error', event, 'media', {
      errorCode: operationalErrorCode(error),
    });
  }

  async ensureParticipant(chatId: number, userId: number) {
    if (
      !(await this.prisma.chatParticipant.findUnique({
        where: { userId_chatId: { userId, chatId } },
      }))
    )
      throw new ForbiddenException('You are not a participant of this chat.');
  }

  async uploadDocument(
    file: Express.Multer.File | undefined,
    ownerId: number,
    chatId: number,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    let output: string | undefined;
    let saved = false;
    try {
      await requireWritableChat(this.prisma, chatId, ownerId);
      const title = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const filename = title.includes('�') ? file.originalname : title;
      validateDocumentFormat(filename);
      validateUploadSize(file.size);
      const storageKey = `media/${randomUUID()}`;
      output = join(uploadRoot(), storageKey);
      await rename(file.path, output);
      const record = await this.saveWithinQuota(ownerId, file.size, async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR SHARE`;
        await requireWritableChat(tx, chatId, ownerId);
        return tx.uploadFile.create({
          data: {
            kind: 'DOCUMENT',
            mimeType: 'application/octet-stream',
            title: filename,
            size: file.size,
            width: 0,
            height: 0,
            storageKey,
            ownerId,
            chatId,
          },
          select: fileSelect,
        });
      });
      saved = true;
      return record;
    } finally {
      await rm(file.path, { force: true });
      if (output && !saved) await rm(output, { force: true });
    }
  }

  async upload(
    file: Express.Multer.File | undefined,
    ownerId: number,
    chatId?: number,
    groupAvatar = false,
    music = false,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    const avatar = chatId === undefined || groupAvatar;
    let output: string | undefined;
    let saved = false;
    let acquired = false;
    try {
      if (groupAvatar)
        await this.ensureGroupOwner(this.prisma, chatId!, ownerId);
      else if (!avatar) await requireWritableChat(this.prisma, chatId, ownerId);
      const { image, audio } = validateUploadFormat(
        file.mimetype,
        avatar,
        music,
      );
      validateUploadSize(file.size);
      if (this.active >= 2)
        throw new ServiceUnavailableException(
          'Media processor is busy. Please try again shortly.',
        );
      this.active++;
      acquired = true;
      const storageKey = `media/${randomUUID()}.${image ? 'webp' : audio ? 'm4a' : 'mp4'}`;
      output = join(uploadRoot(), storageKey);
      const metadata = image
        ? await this.processor.image(file.path, output, avatar)
        : audio
          ? await this.processor.audio(
              file.path,
              output,
              music ? file.originalname : undefined,
            )
          : await this.processor.video(file.path, output);
      if (!avatar) {
        const record = await this.saveWithinQuota(ownerId, metadata.size, async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR SHARE`;
          await requireWritableChat(tx, chatId, ownerId);
          return tx.uploadFile.create({
            data: { ...metadata, storageKey, ownerId, chatId },
            select: fileSelect,
          });
        });
        saved = true;
        return record;
      }
      if (groupAvatar) {
        const { chat, oldId, event } = await this.saveWithinQuota(ownerId, metadata.size,
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId!} FOR UPDATE`;
            const old = await this.ensureGroupOwner(tx, chatId!, ownerId);
            const record = await tx.uploadFile.create({
              data: { ...metadata, storageKey, ownerId, chatId },
            });
            const chat = await tx.chat.update({
              where: { id: chatId },
              data: { avatarId: record.id },
            });
            const event = await this.recordGroupPhotoActivity(
              tx,
              chat,
              ownerId,
              record.id,
            );
            return { chat, oldId: old.avatarId, event };
          },
        );
        saved = true;
        if (oldId)
          await this.removeUnused(oldId).catch((error: unknown) =>
            this.mediaFailure('media.unlink_failed', error),
          );
        this.gateway.broadcast(event);
        await this.notifyGroup(chat.id);
        return chat;
      }
      const profile = await this.saveWithinQuota(ownerId, metadata.size, async (tx) => {
        const { id } = await tx.profile.upsert({
          where: { userId: ownerId },
          create: { userId: ownerId },
          update: {},
          select: { id: true },
        });
        const record = await tx.uploadFile.create({
          data: { ...metadata, storageKey, ownerId, profilePhotoId: id },
          select: { id: true },
        });
        return tx.profile.update({
          where: { id },
          data: { avatarId: record.id },
        });
      });
      saved = true;
      return profile;
    } finally {
      if (acquired) this.active--;
      await rm(file.path, { force: true });
      if (output && !saved) await rm(output, { force: true });
    }
  }

  async remainingUploadBytes(userId: number) {
    const [limits, usage] = await Promise.all([
      effectiveEntitlement(this.prisma, userId), storageUsage(this.prisma, userId),
    ]);
    return Math.max(0, Number(limits.storageBytes - usage.usedBytes));
  }

  async usage(userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const { storageBytes, plan } = await effectiveEntitlement(tx, userId);
      const rows = await tx.$queryRaw<{ kind: string; bytes: bigint; count: number }[]>`
        SELECT "kind", SUM("size"::bigint)::bigint AS bytes, COUNT(*)::int AS count
        FROM "UploadFile" WHERE "ownerId" = ${userId} AND "expiredAt" IS NULL GROUP BY "kind"
      `;
      const used = rows.reduce((total, row) => total + row.bytes, 0n);
      return {
        plan,
        storageBytes: String(storageBytes), usedBytes: String(used),
        remainingBytes: String(storageBytes > used ? storageBytes - used : 0n),
        categories: rows.map(({ kind, bytes, count }) => ({ kind, bytes: String(bytes), count })),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async plans() {
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: { enabled: true },
      orderBy: [{ months: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, months: true, storageBytes: true, contactLimit: true },
    });
    return plans.map((plan) => ({ ...plan, storageBytes: String(plan.storageBytes) }));
  }

  private saveWithinQuota<T>(
    ownerId: number, storedBytes: number, save: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, ownerId);
      await requireUploadSpace(tx, ownerId, storedBytes);
      return save(tx);
    });
  }

  private async ensureGroupOwner(
    tx: Prisma.TransactionClient,
    chatId: number,
    userId: number,
  ) {
    const chat = await tx.chat.findUnique({
      where: { id: chatId },
      include: { participants: { where: { userId }, select: { role: true } } },
    });
    if (!chat?.isGroup || chat.participants[0]?.role !== 'OWNER')
      throw new ForbiddenException(
        chat?.channelVisibility
          ? 'Only the channel owner can change the channel photo.'
          : 'Only the group owner can change the group photo.',
      );
    return chat;
  }

  private async notifyGroup(chatId: number) {
    const members = await this.prisma.chatParticipant.findMany({
      where: { chatId },
      select: { userId: true },
    });
    this.gateway.notifyChatChanged(
      chatId,
      members.map((p) => p.userId),
    );
  }

  private async recordGroupPhotoActivity(
    tx: Prisma.TransactionClient,
    chat: Pick<Chat, 'id' | 'channelVisibility'>,
    userId: number,
    photoId?: string,
  ) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        username: true,
        profile: { select: { firstname: true, lastname: true } },
      },
    });
    const name =
      [user.profile?.firstname, user.profile?.lastname]
        .filter(Boolean)
        .join(' ') ||
      user.username ||
      `User #${userId}`;
    const photoLabel = chat.channelVisibility ? 'channel photo' : 'group photo';
    return tx.message.create({
      data: {
        chatId: chat.id,
        senderId: userId,
        kind: photoId ? 'GROUP_PHOTO_CHANGED' : 'GROUP_PHOTO_REMOVED',
        content: photoId
          ? `${name} changed the ${photoLabel}.`
          : `${name} removed the ${photoLabel}.`,
        attachments: photoId ? { connect: { id: photoId } } : undefined,
      },
      include: messageInclude,
    });
  }

  async removeGroupAvatar(chatId: number, userId: number) {
    const { chat, oldId, event } = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR UPDATE`;
        const old = await this.ensureGroupOwner(tx, chatId, userId);
        const chat = await tx.chat.update({
          where: { id: chatId },
          data: { avatarId: null },
        });
        const event = old.avatarId
          ? await this.recordGroupPhotoActivity(tx, chat, userId)
          : null;
        return { chat, oldId: old.avatarId, event };
      },
    );
    if (oldId)
      await this.removeUnused(oldId).catch((error: unknown) =>
        this.mediaFailure('media.unlink_failed', error),
      );
    if (event) {
      this.gateway.broadcast(event);
      await this.notifyGroup(chatId);
    }
    return chat;
  }

  profilePhotos(userId: number) {
    return this.prisma.uploadFile.findMany({
      where: {
        profilePhoto: { userId, user: { deletedAt: null, disabledAt: null } },
        expiredAt: null,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: fileSelect,
    });
  }

  private async promoteProfilePhoto(tx: Prisma.TransactionClient, profileId: number) {
    const next = await tx.uploadFile.findFirst({
      where: { profilePhotoId: profileId, expiredAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    return tx.profile.update({
      where: { id: profileId },
      data: { avatarId: next?.id ?? null },
    });
  }

  async removeAvatar(userId: number, photoId?: string) {
    const { profile, removed } = await this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      const current = await tx.profile.findUnique({ where: { userId } });
      const id = photoId ?? current?.avatarId;
      if (!id) {
        const profile = current ?? await tx.profile.create({ data: { userId } });
        return { profile, removed: null };
      }
      const removed = current && await tx.uploadFile.findFirst({
        where: { id, ownerId: userId, profilePhotoId: current.id },
        select: { storageKey: true },
      });
      if (!current || !removed) throw new NotFoundException('Profile photo not found.');

      await tx.uploadFile.delete({ where: { id } });
      const profile = current.avatarId === id
        ? await this.promoteProfilePhoto(tx, current.id)
        : current;
      return { profile, removed };
    });
    if (removed)
      await rm(join(uploadRoot(), removed.storageKey), { force: true }).catch((error: unknown) =>
        this.mediaFailure('media.unlink_failed', error),
      );
    return profile;
  }

  async removeDraft(id: string, ownerId: number) {
    const file = await this.prisma.uploadFile.findUnique({ where: { id } });
    if (!file || file.ownerId !== ownerId || file.messageId || !file.chatId)
      throw new NotFoundException('Draft file not found.');
    await this.removeUnused(id);
  }
  private async removeUnused(id: string) {
    const file = await this.prisma.uploadFile.findUnique({ where: { id } });
    if (!file) return;
    const result = await this.prisma.uploadFile.deleteMany({
      where: { id, messageId: null, avatar: null, profilePhotoId: null, groupAvatar: null, expiredAt: null },
    });
    if (result.count)
      await rm(join(uploadRoot(), file.storageKey), { force: true });
  }

  async readable(id: string, userId: number) {
    const file = await this.prisma.uploadFile.findUnique({
      where: { id },
      include: {
        avatar: { select: { id: true } },
        profilePhoto: { select: { user: { select: { disabledAt: true } } } },
        groupAvatar: { select: { id: true } },
      },
    });
    if (!file) throw new NotFoundException('File not found.');
    if (file.groupAvatar) {
      await this.ensureParticipant(file.groupAvatar.id, userId);
    } else if (file.profilePhoto?.user.disabledAt) {
      throw new NotFoundException('File not found.');
    } else if (!file.avatar && !file.profilePhoto) {
      if (!file.chatId) throw new NotFoundException('File not found.');
      await this.ensureParticipant(file.chatId, userId);
      if (!file.messageId && file.ownerId !== userId)
        throw new ForbiddenException();
      if (file.messageId && await this.prisma.messageVisibility.findUnique({
        where: { messageId_userId: { messageId: file.messageId, userId } },
      })) throw new NotFoundException('File not found.');
    }
    if (file.expiredAt) throw new GoneException('This file was deleted.');
    return {
      path: join(uploadRoot(), file.storageKey),
      mimeType: file.mimeType,
      downloadName:
        file.kind === 'DOCUMENT' ? (file.title ?? 'download') : undefined,
    };
  }

  private async expireUploads() {
    const now = new Date();
    const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const candidates = await this.prisma.uploadFile.findMany({
      where: {
        expiredAt: null,
        createdAt: { lte: cutoff },
        owner: { subscriptions: { none: activeSubscription(now) } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, ownerId: true, chatId: true, storageKey: true, profilePhotoId: true },
      take: 500,
    });
    for (const file of candidates) {
      try {
        const expired = await this.prisma.$transaction(async (tx) => {
          // Share the lock order with subscription changes, uploads and forwards.
          await lockChatAccounts(tx, [file.ownerId]);
          if (file.chatId !== null)
            await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${file.chatId} FOR UPDATE`;
          const changed = await tx.uploadFile.updateMany({
            where: {
              id: file.id,
              expiredAt: null,
              owner: { subscriptions: { none: activeSubscription(new Date()) } },
            },
            data: { expiredAt: new Date() },
          });
          if (!changed.count) return null;

          const current = await tx.profile.updateMany({
            where: { avatarId: file.id },
            data: { avatarId: null },
          });
          if (current.count && file.profilePhotoId)
            await this.promoteProfilePhoto(tx, file.profilePhotoId);
          await tx.chat.updateMany({ where: { avatarId: file.id }, data: { avatarId: null } });
          return tx.uploadFile.findUniqueOrThrow({
            where: { id: file.id },
            select: { messageId: true },
          });
        });
        if (!expired) continue;
        await rm(join(uploadRoot(), file.storageKey), { force: true }).catch((error: unknown) =>
          this.mediaFailure('media.unlink_failed', error),
        );
        if (expired.messageId !== null) {
          const message = await this.prisma.message.findUnique({
            where: { id: expired.messageId },
            include: messageInclude,
          });
          if (message) {
            const members = await this.prisma.chatParticipant.findMany({
              where: { chatId: message.chatId },
              select: { userId: true },
            });
            await this.gateway.messageEdited(message, members.map(({ userId }) => userId));
          }
        }
      } catch (error) {
        this.mediaFailure('media.retention_failed', error);
      }
    }
  }

  async cleanup() {
    if (this.cleaning) return;
    this.cleaning = true;
    try {
      await this.expireUploads();
      await this.cleanupUnused();
    } finally {
      this.cleaning = false;
    }
  }

  private async cleanupUnused() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const unused = await this.prisma.uploadFile.findMany({
      where: {
        createdAt: { lt: cutoff },
        expiredAt: null,
        messageId: null,
        avatar: null,
        profilePhotoId: null,
        groupAvatar: null,
      },
      select: { id: true },
      take: 500,
    });
    for (const file of unused) await this.removeUnused(file.id);
    // Also collect abandoned temporary files and output files from interrupted processes.
    for (const folder of ['tmp', 'media']) {
      for (const name of await readdir(join(uploadRoot(), folder))) {
        const path = join(uploadRoot(), folder, name);
        const info = await stat(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
          return null;
        });
        if (!info || info.mtimeMs >= cutoff.getTime()) continue;
        if (
          folder === 'media' &&
          (await this.prisma.uploadFile.findFirst({
            where: { storageKey: `${folder}/${name}`, expiredAt: null },
            select: { id: true },
          }))
        )
          continue;
        await rm(path, { force: true });
      }
    }
  }
}
