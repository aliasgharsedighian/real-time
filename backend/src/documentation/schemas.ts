import type { OpenAPIObject } from '@nestjs/swagger';
import type {
  SchemaObject,
  ReferenceObject,
} from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { uploadPolicy } from '../modules/files-upload/upload.policy';

type Schema = SchemaObject | ReferenceObject;

export const integer = { type: 'integer', example: 42 } as const;
export const text = { type: 'string' } as const;
export const boolean = { type: 'boolean' } as const;
export const uuid = { type: 'string', format: 'uuid' } as const;
const timestamp = { type: 'string', format: 'date-time' } as const;
const nullable = (schema: SchemaObject): SchemaObject => ({
  ...schema,
  nullable: true,
});
export const array = (items: Schema): SchemaObject => ({
  type: 'array',
  items,
});
export const object = (
  properties: Record<string, Schema>,
  optional: string[] = [],
): SchemaObject => ({
  type: 'object',
  properties,
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
});
export const envelope = (data: Schema, status?: number, field = 'statusCode') =>
  object({
    ...(status === undefined
      ? {}
      : { [field]: { ...integer, example: status } }),
    message: text,
    data,
  });

const role = { type: 'string', enum: ['USER', 'ADMIN'] };
const memberRole = { type: 'string', enum: ['OWNER', 'ADMIN', 'MEMBER'] };
const profileSummary = {
  id: integer,
  firstname: nullable(text),
  lastname: nullable(text),
  address: nullable(text),
  avatarId: nullable(uuid),
};
const user = { id: integer, username: nullable(text) };
const userAccount = {
  ...user,
  phoneNumber: nullable(text),
  role,
  createdAt: timestamp,
  updatedAt: timestamp,
};
const deletedAt = {
  ...nullable(timestamp),
  description: 'Deletion timestamp for an anonymized historical account; null for active accounts.',
};
const chatUser = object({
  ...user,
  deletedAt,
  profile: nullable(
    object({ ...profileSummary, showLastSeen: boolean, userId: integer }),
  ),
});
const chat = {
  channelVisibility: nullable({ type: 'string', enum: ['PRIVATE', 'PUBLIC'] }),
  description: nullable(text),
  inviteCode: nullable(uuid),
  id: integer,
  isGroup: boolean,
  savedOwnerId: nullable(integer),
  name: nullable(text),
  avatarId: nullable(uuid),
  createdAt: timestamp,
};
const sidebarChat = {
  chatId: integer,
  title: text,
  avatarId: nullable(uuid),
  isSaved: boolean,
  isDeleted: boolean,
};
const message = {
  id: integer,
  chatId: integer,
  senderId: integer,
  content: { ...text, example: 'Hello' },
  animationId: { ...nullable(text), description: 'Built-in chat animation identifier, or null.' },
  customAnimationId: { ...nullable(uuid), description: 'Custom sticker or GIF asset ID, or null. Use the content label to distinguish Sticker from GIF.' },
  createdAt: timestamp,
  editedAt: nullable(timestamp),
  pinnedAt: nullable(timestamp),
  forwarded: boolean,
  forwardedFromId: nullable(integer),
  savedFromId: nullable(integer),
  channelPostId: nullable(integer),
  channelViewCount: nullable(integer),
  replyToId: nullable(integer),
  replyToPhotoId: nullable(uuid),
  kind: {
    type: 'string',
    enum: [
      'TEXT',
      'MEMBER_LEFT',
      'MEMBER_REMOVED',
      'MEMBER_ADDED',
      'GROUP_PHOTO_CHANGED',
      'GROUP_PHOTO_REMOVED',
    ],
  },
  reactionVersion: integer,
};

export const ref = (name: keyof typeof schemas): ReferenceObject => ({
  $ref: '#/components/schemas/' + name,
});
// Use a typed reference here without making inference of schemas recursive.
const component = (name: string): ReferenceObject => ({
  $ref: '#/components/schemas/' + name,
});

export const schemas = {
  ChatAnimation: object({ id: uuid, kind: { type: 'string', enum: ['STICKER', 'GIF'] } }),
  AdminChatAnimation: object({
    id: uuid,
    kind: { type: 'string', enum: ['STICKER', 'GIF'] },
    catalogName: { type: 'string', example: 'celebration.gif' },
    createdAt: timestamp,
  }),
  ErrorResponse: object(
    {
      statusCode: { ...integer, example: 400 },
      message: { oneOf: [text, array(text)] },
      error: text,
    },
    ['error'],
  ),
  DeviceSession: object({
    id: uuid,
    deviceName: nullable(text),
    lastActiveAt: nullable(timestamp),
    expiresAt: timestamp,
    current: boolean,
  }),
  Tokens: object({
    accessToken: { ...text, example: 'example-access-token' },
    sessionId: { ...text, format: 'uuid', example: '375f9b9a-3bfc-451d-9f98-5220a90d455a' },
  }),
  Profile: object({
    ...profileSummary,
    bio: nullable(text),
    birthDate: nullable(timestamp),
    showLastSeen: boolean,
    userId: integer,
  }),
  User: object({ ...userAccount, email: nullable({ ...text, format: 'email' }), profile: nullable(object(profileSummary)) }, ['username']),
  ContactSearchResult: object({
    ...user,
    profile: nullable(object({
      id: integer,
      firstname: nullable(text),
      lastname: nullable(text),
      avatarId: nullable(uuid),
    })),
  }),
  SidebarSearch: object({
    chats: { ...array(object({ ...sidebarChat, username: nullable(text) })), maxItems: 20 },
    people: {
      ...array(object({
        id: integer,
        title: text,
        username: { ...nullable(text), example: 'karish_nemishe_kard' },
        avatarId: nullable(uuid),
      })),
      maxItems: 5,
    },
    messages: {
      ...array(object({
        ...sidebarChat,
        id: integer,
        content: { ...text, maxLength: 280, example: 'karish ke nemishe kard' },
        createdAt: timestamp,
      })),
      maxItems: 20,
    },
    nextCursor: nullable(integer),
  }),
  UserWithPresenceSetting: object({
    ...userAccount,
    deletedAt,
    profile: nullable(object({ ...profileSummary, showLastSeen: boolean, bio: nullable(text), birthDate: nullable(timestamp) }, ['birthDate'])),
  }),
  CurrentUser: object({
    ...userAccount,
    deletedAt,
    profileComplete: boolean,
    profile: nullable(object({ ...profileSummary, showLastSeen: boolean, bio: nullable(text), birthDate: nullable(timestamp) })),
  }),
  ChatUser: chatUser,
  ChatMemberUser: chatUser,
  BlockedUser: object({
    ...user,
    profile: nullable(object({
      firstname: nullable(text),
      lastname: nullable(text),
      avatarId: nullable(uuid),
    })),
  }),
  ChatMember: object({
    id: integer,
    userId: integer,
    chatId: integer,
    role: memberRole,
    joinedAt: timestamp,
    muted: boolean,
    user: component('ChatMemberUser'),
  }),
  ChannelInvite: object({ name: text, description: nullable(text), subscribers: integer }),
  Chat: object(chat),
  ChatWithMembers: object({
    ...chat,
    subscriberCount: integer,
    participants: {
      ...array(component('ChatMember')),
      description: 'Channel subscribers see only their own membership in history.',
    },
  }, ['subscriberCount']),
  ChatListEntry: object({
    ...chat,
    subscriberCount: integer,
    participants: {
      ...array(component('ChatMember')),
      description: 'Other members. Empty for regular channel subscribers.',
    },
    muted: boolean,
    pinnedAt: { ...nullable(timestamp), description: 'When the current account pinned this chat' },
    myRole: memberRole,
    _count: object({ messages: integer }),
    attention: {
      ...object(
        {
          replies: object({ count: integer, messageId: integer }),
          mentions: object({ count: integer, messageId: integer }),
          reactions: object({
            count: integer,
            messageId: integer,
            reactionVersion: integer,
          }),
        },
        ['replies', 'reactions', 'mentions'],
      ),
      description:
        'Personal pending mentions and unread replies in groups, and unread reactions in direct or group chats. Each category counts messages and identifies its oldest target.',
    },
    messages: array(
      object({
        ...message,
        channelPost: nullable(object({ channelViewCount: integer })),
        attachments: array(component('Attachment')),
        sender: component('ChatUser'),
      }),
    ),
  }, ['subscriberCount']),
  Attachment: object({
    id: uuid,
    kind: {
      type: 'string',
      enum: ['IMAGE', 'VIDEO', 'AUDIO', 'MUSIC', 'DOCUMENT'],
    },
    mimeType: text,
    size: integer,
    width: integer,
    height: integer,
    duration: nullable({ type: 'number' }),
    title: {
      ...nullable(text),
      description: 'Track title or original document filename',
    },
    artist: nullable(text),
    expiredAt: nullable({ type: 'string', format: 'date-time', description: 'When retention removed the file; null while available' }),
  }),
  UploadPolicy: object({
    documentExtensions: {
      ...array(text),
      example: uploadPolicy.documentExtensions,
    },
    audioMimeTypes: { ...array(text), example: uploadPolicy.audioMimeTypes },
    imageMimeTypes: { ...array(text), example: uploadPolicy.imageMimeTypes },
    videoMimeTypes: { ...array(text), example: uploadPolicy.videoMimeTypes },
  }),
  Receipt: object({
    id: integer,
    messageId: integer,
    userId: integer,
    readAt: timestamp,
  }),
  ReaderUser: object({
    ...user,
    deletedAt,
    profile: nullable(
      object({
        firstname: nullable(text),
        lastname: nullable(text),
        avatarId: nullable(uuid),
      }),
    ),
  }),
  Reader: object({
    messageId: integer,
    userId: integer,
    readAt: timestamp,
    user: component('ReaderUser'),
  }),
  Mention: object({
    token: { ...text, example: '@alice' },
    userId: integer,
  }),
  Reaction: object({
    userId: integer,
    emoji: { ...text, example: '👍' },
    user: component('ReaderUser'),
  }),
  ReactionState: object({
    chatId: integer,
    messageId: integer,
    reactionVersion: integer,
    reactions: array(component('Reaction')),
  }),
  ReplyMessage: {
    ...object({
      ...message,
      sender: component('ChatUser'),
      attachments: array(component('Attachment')),
    }),
    nullable: true,
  },
  Message: object(
    {
      ...message,
      sender: component('ChatUser'),
      attachments: array(component('Attachment')),
      readStatuses: { ...array(component('Receipt')), description: 'Channel responses omit other accounts’ read receipts.' },
      reactions: array(component('Reaction')),
      mentions: array(component('Mention')),
      forwardedFrom: nullable(chatUser),
      savedFrom: nullable(object({ id: integer, chatId: integer })),
      channelPost: nullable(object({ channelViewCount: integer })),
      replyTo: component('ReplyMessage'),
    },
    ['readStatuses'],
  ),
  UnreadMessage: object({
    ...message,
    channelPost: nullable(object({ channelViewCount: integer })),
    mentions: array(component('Mention')),
    sender: object({ ...user, deletedAt }),
  }),
  PinnedMessage: object({
    id: integer,
    content: text,
    createdAt: timestamp,
    sender: component('ChatUser'),
    attachments: array(component('Attachment')),
  }),
  SearchHit: object(
    {
      id: integer,
      chatId: integer,
      senderId: integer,
      createdAt: timestamp,
      content: text,
      music: array(object({ title: nullable(text), artist: nullable(text) })),
      sender: component('ChatUser'),
    },
    ['sender'],
  ),
  SharedContent: object({
    counts: object({
      IMAGE: integer,
      VIDEO: integer,
      AUDIO: integer,
      MUSIC: integer,
      LINK: integer,
    }),
    messages: array(component('Message')),
    nextCursor: nullable(integer),
  }),
  MessageDays: object({
    days: array(
      object({
        date: { ...text, format: 'date' },
        messageId: integer,
      }),
    ),
  }),
  MessageSearch: object({
    messages: array(component('SearchHit')),
    nextCursor: nullable(integer),
  }),
  MessageWindow: object({
    messages: array(component('Message')),
    unreadIds: array(integer),
    beforeId: nullable(integer),
    afterId: nullable(integer),
  }),
  ChatHistory: object(
    {
      unreadCount: integer,
      firstUnreadId: nullable(integer),
      users: array(component('ChatMember')),
      chat: component('ChatWithMembers'),
      chats: array(component('Message')),
      unreadMessages: array(component('Message')),
    },
    ['users'],
  ),
} satisfies NonNullable<OpenAPIObject['components']>['schemas'];

export const nullData: SchemaObject = {
  type: 'object',
  nullable: true,
  enum: [null],
};
export const userNotFound = object({
  statusCode: { ...integer, enum: [404], example: 404 },
  message: { ...text, example: 'user not found' },
});
