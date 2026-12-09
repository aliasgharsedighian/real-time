import { Prisma, type ChatMemberRole } from '@prisma/client';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

export async function lockChatAccounts(tx: Prisma.TransactionClient, ids: number[]) {
  if (!ids.length) return;
  // Take account locks before chat row locks when changing membership.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id IN (${Prisma.join(ids)})
    ORDER BY id FOR NO KEY UPDATE`;
}

export async function lockActiveAccount(tx: Prisma.TransactionClient, id: number) {
  await lockChatAccounts(tx, [id]);
  if (!(await tx.user.findUnique({
    where: { id, deletedAt: null, disabledAt: null },
    select: { id: true },
  }))) throw new UnauthorizedException();
}

export async function requireWritableChat(
  db: Pick<Prisma.TransactionClient, 'chatParticipant'>,
  chatId: number,
  userId: number,
) {
  const { chat, role } = await requireActiveConversation(db, chatId, userId);
  requireChannelPublisher(chat, role);
  return chat;
}

export async function requireActiveConversation(
  db: Pick<Prisma.TransactionClient, 'chatParticipant'>,
  chatId: number,
  userId: number,
) {
  const membership = await db.chatParticipant.findUnique({
    where: { userId_chatId: { userId, chatId }, user: { deletedAt: null, disabledAt: null } },
    select: {
      role: true,
      chat: {
        select: {
          isGroup: true,
          channelVisibility: true,
          savedOwnerId: true,
          participants: {
            where: { user: { deletedAt: { not: null } } },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });
  if (!membership)
    throw new ForbiddenException('Conversation unavailable.');
  if (!membership.chat.isGroup && membership.chat.participants.length)
    throw new ForbiddenException('This conversation is read-only because the account was deleted.');
  return membership;
}

export function canViewChatRoster(channelVisibility: string | null | undefined, role?: ChatMemberRole) {
  return !channelVisibility || role === 'OWNER' || role === 'ADMIN';
}

export function chatRosterForViewer<T extends { userId: number; role: ChatMemberRole }>(
  chat: { channelVisibility: string | null; participants: T[] },
  userId: number,
) {
  const viewer = chat.participants.find((member) => member.userId === userId);
  return {
    participants: canViewChatRoster(chat.channelVisibility, viewer?.role)
      ? chat.participants
      : viewer ? [viewer] : [],
    ...(chat.channelVisibility && { subscriberCount: chat.participants.length }),
  };
}

export function requireChannelPublisher(
  chat: { channelVisibility: string | null },
  role: ChatMemberRole,
) {
  if (!canViewChatRoster(chat.channelVisibility, role))
    throw new ForbiddenException('Only channel owners and admins can publish.');
}

export async function directChatBlock(
  db: Pick<Prisma.TransactionClient, 'userBlock'>,
  chat: { isGroup: boolean; savedOwnerId: number | null },
  chatId: number,
  userId: number,
) {
  if (chat.isGroup || chat.savedOwnerId !== null) return;
  const membership = { some: { chatId } };
  const blocks = await db.userBlock.findMany({
    where: {
      OR: [
        { blockerId: userId, blocked: { chats: membership } },
        { blockedId: userId, blocker: { chats: membership } },
      ],
    },
    select: { blockerId: true },
  });
  if (blocks.some(({ blockerId }) => blockerId !== userId)) return 'incoming';
  if (blocks.length) return 'outgoing';
}

export async function requireUnblockedDirectChat(
  db: Pick<Prisma.TransactionClient, 'userBlock'>,
  chat: { isGroup: boolean; savedOwnerId: number | null },
  chatId: number,
  userId: number,
) {
  const block = await directChatBlock(db, chat, chatId, userId);
  if (block === 'incoming')
    throw new ForbiddenException('This user has blocked you.');
  if (block === 'outgoing')
    throw new ForbiddenException('You blocked this user. Unblock them to send messages.');
}

// Block changes take the same account locks as sends, before any chat locks.
export async function messageVisibilityForSend(
  tx: Prisma.TransactionClient,
  chatId: number,
  senderId: number,
) {
  const chat = await tx.chat.findUniqueOrThrow({
    where: { id: chatId },
    select: { isGroup: true, savedOwnerId: true },
  });
  if (chat.savedOwnerId !== null) return;
  const membership = { some: { chatId } };
  if (!chat.isGroup) {
    await requireUnblockedDirectChat(tx, chat, chatId, senderId);
    return;
  }
  const blocks = await tx.userBlock.findMany({
    where: { blockedId: senderId, blocker: { chats: membership } },
    select: { blockerId: true },
  });
  if (blocks.length) {
    return { createMany: { data: blocks.map(({ blockerId }) => ({ userId: blockerId })) } };
  }
}
