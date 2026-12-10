import { OperationalLogs } from '../../libs/operational-logs/operational-logs.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Message } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { ChatGateway } from '../../gateway/chat/gateway';
import { lockActiveAccount, lockChatAccounts, messageVisibilityForSend } from '../../gateway/chat/chat-access';
import { chatMemberUserSelect, chatUserSelect, messageInclude } from './message-include';
import { resolveGroupMentions } from './message-mentions';
import { ChannelSettingsDto, CreateChatRequestDto } from './polling.request.dto';
import { requireContactSpace } from '../admin/entitlements';

const includeMembers = {
  participants: {
    include: { user: { select: chatMemberUserSelect } },
  },
} satisfies Prisma.ChatInclude;

function memberName(user: {
  id: number;
  username: string | null;
  profile: { firstname: string | null; lastname: string | null } | null;
}) {
  return (
    [user.profile?.firstname, user.profile?.lastname]
      .filter(Boolean)
      .join(' ') ||
    user.username ||
    `User #${user.id}`
  );
}

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly logs: OperationalLogs,
  ) {}

  async create(userId: number, dto: CreateChatRequestDto) {
    const ids = [...new Set([userId, ...dto.participant])];
    const isGroup = dto.isGroup ?? ids.length > 2;
    if (ids.length < 2 || ids.length > 100 || (!isGroup && ids.length !== 2))
      throw new BadRequestException(
        'Choose one contact for a direct chat or up to 99 for a group.',
      );
    if (isGroup && !dto.name?.trim())
      throw new BadRequestException('A group name is required.');
    const { chat, initialMention } = await this.prisma.$transaction(async (tx) => {
      await lockChatAccounts(tx, ids);
      await this.validateUsers(tx, ids);
      if (!isGroup) {
        const existing = await tx.chat.findFirst({
          where: {
            isGroup: false,
            savedOwnerId: null,
            AND: ids.map((id) => ({ participants: { some: { userId: id } } })),
          },
          include: includeMembers,
        });
        if (existing) return { chat: existing };
        for (const id of ids) await requireContactSpace(tx, id);
      }
      const created = await tx.chat.create({
        data: {
          isGroup,
          name: isGroup ? dto.name!.trim() : null,
          participants: {
            create: ids.map((id) => ({
              userId: id,
              role: isGroup && id === userId ? 'OWNER' : 'MEMBER',
            })),
          },
        },
        include: includeMembers,
      });
      const content = dto.firstMessage?.trim();
      if (!content) return { chat: created };
      const hiddenFor = await messageVisibilityForSend(tx, created.id, userId);
      const mentions = isGroup ? await resolveGroupMentions(tx, created.id, userId, content) : [];
      const message = await tx.message.create({
        data: {
          chatId: created.id,
          senderId: userId,
          content,
          hiddenFor,
          mentions: mentions.length ? { createMany: { data: mentions } } : undefined,
        },
        include: messageInclude,
      });
      return { chat: created, initialMention: mentions.length ? message : undefined };
    });
    if (isGroup)
      this.logs.record('info', 'group.created', 'groups', {
        actorId: userId,
        chatId: chat.id,
      });
    this.gateway.notifyChatChanged(chat.id, ids);
    if (initialMention)
      await this.gateway.broadcast(initialMention, initialMention.mentions.map(({ userId }) => userId));
    return { statusCode: 201, message: 'Chat ready', data: chat };
  }

  private async validateUsers(tx: Prisma.TransactionClient, ids: number[]) {
    const count = await tx.user.count({ where: { id: { in: ids }, deletedAt: null, disabledAt: null } });
    if (count !== ids.length)
      throw new BadRequestException('One or more users do not exist.');
  }

  async createChannel(userId: number, dto: ChannelSettingsDto) {
    const data = await this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      return tx.chat.create({
        data: {
          isGroup: true,
          name: dto.name,
          description: dto.description?.trim() || null,
          channelVisibility: dto.visibility,
          inviteCode: dto.visibility === 'PUBLIC' ? randomUUID() : null,
          participants: { create: { userId, role: 'OWNER' } },
        },
        include: includeMembers,
      });
    });
    this.logs.record('info', 'channel.created', 'groups', { actorId: userId, chatId: data.id });
    this.gateway.notifyChatChanged(data.id, [userId]);
    return { data, message: 'Channel created' };
  }

  async updateChannel(chatId: number, userId: number, dto: ChannelSettingsDto) {
    const data = await this.prisma.$transaction(async (tx) => {
      const channel = await this.group(tx, chatId, userId);
      if (!channel.channelVisibility) throw new NotFoundException('Channel unavailable.');
      return tx.chat.update({
        where: { id: chatId },
        data: {
          name: dto.name,
          description: dto.description?.trim() || null,
          channelVisibility: dto.visibility,
          inviteCode: dto.visibility === 'PUBLIC' ? channel.inviteCode ?? randomUUID() : null,
        },
        include: includeMembers,
      });
    });
    this.gateway.notifyChatChanged(chatId, data.participants.map((p) => p.userId));
    return { data, message: 'Channel updated' };
  }

  async previewInvite(code: string) {
    const channel = await this.prisma.chat.findUnique({
      where: { inviteCode: code, channelVisibility: 'PUBLIC' },
      select: { name: true, description: true, _count: { select: { participants: true } } },
    });
    if (!channel || !channel._count.participants)
      throw new NotFoundException('Channel invitation unavailable.');
    return {
      data: { name: channel.name, description: channel.description, subscribers: channel._count.participants },
      message: 'Invitation loaded',
    };
  }

  async joinChannel(code: string, userId: number) {
    const { chatId, users } = await this.prisma.$transaction(async (tx) => {
      await lockActiveAccount(tx, userId);
      const [channel] = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "Chat"
        WHERE "inviteCode" = ${code}::uuid AND "channelVisibility" = 'PUBLIC'
        FOR UPDATE
      `;
      if (!channel) throw new NotFoundException('Channel invitation unavailable.');
      const chatId = channel.id;
      const participants = await tx.chatParticipant.findMany({
        where: { chatId },
        select: { userId: true, role: true },
      });
      if (!participants.some((p) => p.role === 'OWNER'))
        throw new NotFoundException('Channel invitation unavailable.');
      await tx.chatParticipant.upsert({
        where: { userId_chatId: { userId, chatId } },
        create: { userId, chatId },
        update: { hidden: false },
      });
      return { chatId, users: [...new Set([userId, ...participants.map((p) => p.userId)])] };
    });
    this.gateway.notifyChatChanged(chatId, users);
    return { data: { id: chatId }, message: 'Channel joined' };
  }

  async setChannelAdmin(chatId: number, userId: number, targetId: number, admin: boolean) {
    const users = await this.prisma.$transaction(async (tx) => {
      const channel = await this.group(tx, chatId, userId);
      if (!channel.channelVisibility) throw new NotFoundException('Channel unavailable.');
      const target = channel.participants.find((p) => p.userId === targetId);
      if (!target) throw new NotFoundException('Subscriber not found.');
      if (target.role === 'OWNER') throw new ForbiddenException('The owner’s role cannot be changed here.');
      await tx.chatParticipant.update({
        where: { id: target.id },
        data: { role: admin ? 'ADMIN' : 'MEMBER' },
      });
      return channel.participants.map((p) => p.userId);
    });
    this.gateway.notifyChatChanged(chatId, users);
    return { data: null, message: 'Channel role updated' };
  }

  // Lock the group row so concurrent additions, removals and ownership changes stay consistent.
  private async group(
    tx: Prisma.TransactionClient,
    chatId: number,
    userId: number,
    access: 'owner' | 'manager' | 'member' = 'owner',
  ) {
    await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR UPDATE`;
    const chat = await tx.chat.findUnique({
      where: { id: chatId },
      include: includeMembers,
    });
    const member = chat?.participants.find((p) => p.userId === userId);
    if (!member) throw new NotFoundException('Conversation unavailable.');
    if (!chat!.isGroup) throw new BadRequestException('This is not a group.');
    const admin = !!chat!.channelVisibility && member.role === 'ADMIN';
    if (access !== 'member' && member.role !== 'OWNER' && !(access === 'manager' && admin))
      throw new ForbiddenException(chat!.channelVisibility
        ? 'You do not have permission to manage this channel.'
        : 'Only the group owner can do this.');
    return chat!;
  }

  async rename(chatId: number, userId: number, name: string) {
    const chat = await this.prisma.$transaction(async (tx) => {
      await this.group(tx, chatId, userId);
      return tx.chat.update({
        where: { id: chatId },
        data: { name },
        include: includeMembers,
      });
    });
    this.gateway.notifyChatChanged(
      chatId,
      chat.participants.map((p) => p.userId),
    );
    return { data: chat, message: 'Group updated' };
  }

  async add(chatId: number, userId: number, participants: number[]) {
    const { chat, events } = await this.prisma.$transaction(async (tx) => {
      await lockChatAccounts(tx, participants);
      const group = await this.group(tx, chatId, userId, 'manager');
      const added = [...new Set(participants)].filter(
        (id) => !group.participants.some((p) => p.userId === id),
      );
      if (!group.channelVisibility && group.participants.length + added.length > 100)
        throw new BadRequestException('Groups support up to 100 members.');
      await this.validateUsers(tx, added);
      await tx.chatParticipant.createMany({
        data: added.map((id) => ({ chatId, userId: id })),
      });
      const chat = await tx.chat.findUniqueOrThrow({
        where: { id: chatId },
        include: includeMembers,
      });
      const events: Message[] = [];
      if (chat.channelVisibility) return { chat, events };
      for (const id of added) {
        const member = chat.participants.find((p) => p.userId === id)!;
        events.push(
          await tx.message.create({
            data: {
              chatId,
              senderId: userId,
              kind: 'MEMBER_ADDED',
              content: `${memberName(member.user)} was added to the group.`,
            },
            include: {
              sender: { select: chatUserSelect },
              attachments: true,
              readStatuses: true,
            },
          }),
        );
      }
      return { chat, events };
    });
    if (events.length)
      this.logs.record('info', 'group.members_added', 'groups', {
        actorId: userId,
        chatId,
        count: events.length,
      });
    for (const event of events) this.gateway.broadcast(event);
    this.gateway.notifyChatChanged(
      chatId,
      chat.participants.map((p) => p.userId),
    );
    return { data: chat, message: 'Members added' };
  }

  async remove(chatId: number, userId: number, targetId: number) {
    const { remaining, event } = await this.prisma.$transaction(async (tx) => {
      const group = await this.group(tx, chatId, userId, userId === targetId ? 'member' : 'manager');
      const target = group.participants.find((p) => p.userId === targetId);
      if (!target) throw new NotFoundException('Member not found.');
      if (target.role === 'OWNER' && userId !== targetId)
        throw new ForbiddenException('The owner cannot be removed.');
      const others = group.participants
        .filter((p) => p.userId !== targetId)
        .sort((a, b) => a.id - b.id);
      if (group.channelVisibility) {
        const actor = group.participants.find((p) => p.userId === userId)!;
        if (target.role === 'OWNER')
          throw new ForbiddenException('Transfer ownership or delete the channel before leaving.');
        if (actor.role === 'ADMIN' && target.role === 'ADMIN' && targetId !== userId)
          throw new ForbiddenException('Only the owner can remove another admin.');
        await tx.chatParticipant.delete({ where: { id: target.id } });
        return { remaining: others.map((p) => p.userId), event: undefined };
      }
      if (target.role === 'OWNER' && others.length) {
        await tx.chatParticipant.update({
          where: { id: others[0].id },
          data: { role: 'OWNER' },
        });
      }
      await tx.chatParticipant.delete({ where: { id: target.id } });
      const actor = group.participants.find((p) => p.userId === userId)!;
      const left = userId === targetId;
      const event = await tx.message.create({
        data: {
          chatId,
          senderId: userId,
          kind: left ? 'MEMBER_LEFT' : 'MEMBER_REMOVED',
          content: left
            ? `${memberName(target.user)} left the group.`
            : `${memberName(actor.user)} removed ${memberName(target.user)} from the group.`,
        },
        include: {
          sender: { select: chatUserSelect },
          attachments: true,
          readStatuses: true,
        },
      });
      return { remaining: others.map((p) => p.userId), event };
    });
    this.logs.record(
      'info',
      userId === targetId ? 'group.member_left' : 'group.member_removed',
      'groups',
      { actorId: userId, chatId, targetUserId: targetId },
    );
    this.gateway.removeChatMember(chatId, targetId);
    if (event) this.gateway.broadcast(event);
    this.gateway.notifyChatChanged(chatId, remaining);
    return { data: null, message: 'Member left the group' };
  }

  async transfer(chatId: number, userId: number, targetId: number) {
    const chat = await this.prisma.$transaction(async (tx) => {
      const group = await this.group(tx, chatId, userId);
      if (!group.participants.some((p) => p.userId === targetId))
        throw new BadRequestException('Choose an existing member.');
      if (group.channelVisibility) {
        if (userId === targetId) return group;
        await tx.chatParticipant.update({
          where: { userId_chatId: { userId, chatId } },
          data: { role: 'ADMIN' },
        });
      } else {
        await tx.chatParticipant.updateMany({
          where: { chatId },
          data: { role: 'MEMBER' },
        });
      }
      await tx.chatParticipant.update({
        where: { userId_chatId: { userId: targetId, chatId } },
        data: { role: 'OWNER' },
      });
      return tx.chat.findUniqueOrThrow({
        where: { id: chatId },
        include: includeMembers,
      });
    });
    this.logs.record('info', 'group.owner_transferred', 'groups', {
      actorId: userId,
      chatId,
      targetUserId: targetId,
    });
    this.gateway.notifyChatChanged(
      chatId,
      chat.participants.map((p) => p.userId),
    );
    return { data: chat, message: 'Ownership transferred' };
  }
}
