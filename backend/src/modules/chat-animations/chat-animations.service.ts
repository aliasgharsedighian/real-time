import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, PayloadTooLargeException } from '@nestjs/common';
import type { ChatAnimationKind } from '@prisma/client';
import { lockActiveAccount } from '../../gateway/chat/chat-access';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { visibleMessages } from '../polling/message-visibility';
import { prepareAnimation } from './animation-upload';
import { lockAnimation } from './animation-access';

const day = 24 * 60 * 60 * 1000;
const uploadBudget = 64 * 1024 * 1024;
const libraryLimit = 200;
const descriptor = { id: true, kind: true } as const;
export const publishedAnimations = { published: true } as const;
export const catalogOrder = [{ createdAt: 'desc' }, { id: 'asc' }] as const;
const visibleInChat = (userId: number) => ({
  ...visibleMessages(userId),
  chat: { participants: { some: { userId, hidden: false } } },
});

@Injectable()
export class ChatAnimationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatAnimationsService.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    const cleanup = () => void this.prisma.chatAnimation.deleteMany({
      where: {
        published: false,
        createdAt: { lt: new Date(Date.now() - day) },
        messages: { none: {} },
        savedBy: { none: {} },
      },
    }).catch(() => this.logger.warn('Animation cleanup failed. It will be retried.'));
    this.timer = setInterval(cleanup, 60 * 60 * 1000);
    this.timer.unref();
    cleanup();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async list(userId: number) {
    const rows = await this.prisma.savedChatAnimation.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { animationId: 'asc' }],
      select: { animation: { select: descriptor } },
      take: libraryLimit,
    });
    return rows.map(({ animation }) => animation);
  }

  listPublished(userId: number) {
    return this.prisma.chatAnimation.findMany({
      where: { ...publishedAnimations, hiddenBy: { none: { userId } } },
      orderBy: [...catalogOrder],
      select: descriptor,
    });
  }

  async hidePublished(userId: number, animationId: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      const animation = await tx.chatAnimation.findFirst({
        where: { id: animationId, catalogName: { not: null } },
        select: { id: true },
      });
      if (!animation || !(await lockAnimation(tx, animationId)))
        throw new NotFoundException('Public animation unavailable.');
      const key = { userId, animationId };
      await tx.hiddenChatAnimation.createMany({ data: key, skipDuplicates: true });
      await tx.savedChatAnimation.deleteMany({ where: key });
    });
  }

  async upload(userId: number, kind: ChatAnimationKind, file?: Express.Multer.File) {
    const { data, mimeType } = await prepareAnimation(file, kind);
    return this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      const usage = await tx.chatAnimation.aggregate({
        where: { ownerId: userId },
        _sum: { byteSize: true },
      });
      if ((usage._sum.byteSize ?? 0) + data.length > uploadBudget)
        throw new PayloadTooLargeException('Your animation upload storage is full.');
      return tx.chatAnimation.create({
        data: { ownerId: userId, kind, mimeType, byteSize: data.length, data: Uint8Array.from(data) },
        select: descriptor,
      });
    });
  }

  async content(id: string, userId: number) {
    const asset = await this.prisma.chatAnimation.findFirst({
      where: {
        id,
        OR: [
          publishedAnimations,
          { ownerId: userId },
          { savedBy: { some: { userId } } },
          { messages: { some: visibleInChat(userId) } },
        ],
      },
      select: { data: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException('Animation unavailable.');
    return asset;
  }

  async save(userId: number, messageId: number) {
    return this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      const message = await tx.message.findFirst({
        where: { id: messageId, ...visibleInChat(userId), customAnimationId: { not: null } },
        select: { customAnimation: { select: descriptor } },
      });
      if (!message?.customAnimation) throw new NotFoundException('Animation message unavailable.');
      const asset = message.customAnimation;
      if (!(await lockAnimation(tx, asset.id)))
        throw new NotFoundException('Animation unavailable.');
      const key = { userId, animationId: asset.id };
      await tx.hiddenChatAnimation.deleteMany({ where: key });
      if (await tx.savedChatAnimation.findUnique({ where: { userId_animationId: key } }))
        return asset;
      if (await tx.savedChatAnimation.count({ where: { userId } }) >= libraryLimit)
        throw new PayloadTooLargeException('Your saved animation library is full.');
      await tx.savedChatAnimation.create({ data: key });
      return asset;
    });
  }

  async remove(userId: number, animationId: string) {
    await this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      await tx.savedChatAnimation.deleteMany({ where: { userId, animationId } });
    });
  }
}
