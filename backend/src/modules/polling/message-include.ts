import { messageAttachments } from '../files-upload/upload.policy';
export const chatUserSelect = {
  id: true,
  email: true,
  deletedAt: true,
  profile: true,
} as const;

export const chatMemberUserSelect = { ...chatUserSelect, username: true } as const;
export const messageMentions = { select: { token: true, userId: true } } as const;

export const reactionSelect = {
  userId: true,
  emoji: true,
  user: {
    select: {
      id: true,
      email: true,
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
  readStatuses: true,
} as const;
