import { messageAttachments } from '../files-upload/upload.policy';
import type { Prisma } from '@prisma/client';

export function messageReadStatuses(viewerId?: number) {
  const nonChannel = { message: { chat: { channelVisibility: null } } };
  return {
    where: viewerId === undefined ? nonChannel : { OR: [nonChannel, { userId: viewerId }] },
  } satisfies Prisma.Message$readStatusesArgs;
}

export const chatUserSelect = {
  id: true,
  username: true,
  deletedAt: true,
  profile: { select: { id: true, userId: true, firstname: true, lastname: true, address: true, avatarId: true, showLastSeen: true } },
} as const;

export const chatMemberUserSelect = chatUserSelect;
export const messageMentions = { select: { token: true, userId: true } } as const;

export const reactionSelect = {
  userId: true,
  emoji: true,
  user: {
    select: {
      id: true,
      username: true,
      deletedAt: true,
      profile: { select: { firstname: true, lastname: true, avatarId: true } },
    },
  },
} as const;
export const messageRelations = {
  channelPost: { select: { channelViewCount: true } },
  mentions: messageMentions,
  reactions: { select: reactionSelect, orderBy: { userId: 'asc' } },
  savedFrom: { select: { id: true, chatId: true } },
  forwardedFrom: { select: chatUserSelect },
  replyTo: {
    include: {
      sender: { select: chatUserSelect },
      attachments: messageAttachments,
    },
  },
} as const;
export const messageInclude = {
  ...messageRelations,
  sender: { select: chatUserSelect },
  attachments: messageAttachments,
  readStatuses: messageReadStatuses(),
} as const;
