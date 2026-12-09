import {
  operationalErrorCode,
  OperationalLogs,
} from '../../libs/operational-logs/operational-logs.service';
import { redactReply } from '../../modules/polling/message-visibility';
import {
  NotificationsService,
  SentMessage,
} from '../../modules/notifications/notifications.service';
import { NotificationPresenceService } from '../../modules/notifications/notification-presence.service';
import {
  WebSocketGateway,
  WebSocketServer,
  ConnectedSocket,
  SubscribeMessage,
  MessageBody,
  OnGatewayInit,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { allowsBrowserOrigin, corsOrigin } from '../../config/browser-origin';
import { type AccessClaims, accessJwt, activeSession } from '../../modules/auth/token.service';
import { Server, Socket } from 'socket.io';
import { Prisma } from '@prisma/client';
import type { reactionSelect } from '../../modules/polling/message-include';
import { directChatBlock, lockChatAccounts, requireWritableChat } from './chat-access';
import { ChatService } from './chat.service';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { CallsService } from './calls.service';
import { PresenceService } from '../../modules/presence/presence.service';
import { ChatTypingService } from './chat-typing.service';

type ChatSocketData = {
  userId: number;
  sessionId: string;
  expiresAt: number;
  expiryTimer?: ReturnType<typeof setTimeout>;
  renewalTimer?: ReturnType<typeof setTimeout>;
};

function isInternalSocketError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientValidationError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError ||
    error instanceof TypeError
  );
}

@WebSocketGateway({
  cors: { origin: corsOrigin, credentials: false },
  allowRequest: (req, callback) => callback(null, allowsBrowserOrigin(req.headers.origin)),
  namespace: '/chat',
})
export class ChatGateway implements OnGatewayInit {
  private readonly typingSequence = new WeakMap<Socket, Map<number, number>>();
  @WebSocketServer() server: Server;
  constructor(
    private readonly chatService: ChatService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly calls: CallsService,
    private readonly notifications: NotificationsService,
    private readonly presence: NotificationPresenceService,
    private readonly chatPresence: PresenceService,
    private readonly chatTyping: ChatTypingService,
    private readonly logs: OperationalLogs,
  ) {}
  afterInit(server: Server) {
    this.calls.server = server;
    this.chatPresence.server = server;
    this.chatTyping.server = server;
    server.use((client, next) => {
      void this.authenticate(client).then(
        () => next(),
        (error: unknown) => {
          if (isInternalSocketError(error))
            this.logSocketFailure('handshake', error);
          next(new Error('Unauthorized'));
        },
      );
    });
  }
  async handleConnection(client: Socket) {
    const data = client.data as ChatSocketData;
    let started = Date.now();
    let packets = 0;
    client.use((_, next) => {
      const now = Date.now();
      if (now - started >= 10_000) {
        started = now;
        packets = 0;
      }
      if (++packets > 120) {
        this.logs.record('warn', 'socket.rate_limited', 'socket');
        client.disconnect(true);
        return;
      }
      next();
    });
    this.scheduleExpiry(client);
    // Recheck after the namespace connection is established to cover simultaneous logout.
    const active = await this.prisma.authSession.findFirst({
      where: { id: data.sessionId, expiresAt: { gt: new Date() }, user: { deletedAt: null } },
      select: { id: true },
    }).catch((error: unknown) => {
      this.logSocketFailure('connection_recheck', error);
      return null;
    });
    if (!active) {
      client.disconnect(true);
      return;
    }
    if (client.connected) await this.chatPresence.connect(client.id, data.userId);
  }
  handleDisconnect(client: Socket) {
    const data = client.data as ChatSocketData;
    clearTimeout(data.expiryTimer);
    clearTimeout(data.renewalTimer);
    this.chatTyping.remove(client.id);
    this.calls.disconnect(client);
    this.presence.remove(client.id);
    return this.chatPresence.disconnect(client.id);
  }
  private scheduleExpiry(client: Socket) {
    const data = client.data as ChatSocketData;
    clearTimeout(data.expiryTimer);
    clearTimeout(data.renewalTimer);
    const remaining = Math.max(0, data.expiresAt - Date.now());
    data.expiryTimer = setTimeout(() => client.disconnect(true), remaining);
    data.renewalTimer = setTimeout(() => client.emit('session:expiring'), Math.max(0, remaining - 60_000));
    data.expiryTimer.unref();
    data.renewalTimer.unref();
  }

  @SubscribeMessage('session:renew')
  async renewSession(@ConnectedSocket() client: Socket, @MessageBody() body: { token?: unknown }) {
    try {
      const userId = this.userId(client);
      const data = client.data as ChatSocketData;
      const claims = await this.verifySessionToken(body?.token);
      if (!client.connected || this.userId(client) !== userId ||
          claims.sub !== userId || claims.sid !== data.sessionId)
        return { ok: false };
      if (claims.exp * 1000 > data.expiresAt) {
        data.expiresAt = claims.exp * 1000;
        this.scheduleExpiry(client);
      }
      return { ok: true };
    } catch (error) {
      if (isInternalSocketError(error)) this.logSocketFailure('session:renew', error);
      return { ok: false };
    }
  }

  @SubscribeMessage('call:list')
  async callList(@ConnectedSocket() client: Socket) {
    try {
      return await this.calls.list(this.userId(client));
    } catch (error) {
      return this.failure(client, error, 'call:list');
    }
  }
  @SubscribeMessage('call:config')
  callConfig(@ConnectedSocket() client: Socket) {
    try {
      this.userId(client);
      return this.calls.iceServers();
    } catch (error) {
      return this.failure(client, error, 'call:config');
    }
  }
  @SubscribeMessage('call:pending')
  callPending(@ConnectedSocket() client: Socket) {
    try {
      return this.calls.pending(this.userId(client));
    } catch (error) {
      return this.failure(client, error, 'call:pending');
    }
  }
  @SubscribeMessage('call:start')
  async callStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; mode: string },
  ) {
    try {
      return await this.calls.start(client, this.userId(client), payload);
    } catch (error) {
      return this.failure(client, error, 'call:start');
    }
  }
  @SubscribeMessage('call:accept')
  async callAccept(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { id: string },
  ) {
    try {
      return await this.calls.accept(client, this.userId(client), payload?.id);
    } catch (error) {
      return this.failure(client, error, 'call:accept');
    }
  }
  @SubscribeMessage('call:end')
  async callEnd(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { id: string; failed?: boolean },
  ) {
    try {
      return await this.calls.end(
        client,
        this.userId(client),
        payload?.id,
        payload?.failed === true,
      );
    } catch (error) {
      return this.failure(client, error, 'call:end');
    }
  }
  @SubscribeMessage('call:connected')
  async callConnected(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { id: string },
  ) {
    try {
      return await this.calls.connected(
        client,
        this.userId(client),
        payload?.id,
      );
    } catch (error) {
      return this.failure(client, error, 'call:connected');
    }
  }
  @SubscribeMessage('call:signal')
  callSignal(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { id: string; signal: unknown },
  ) {
    try {
      return this.calls.signal(client, this.userId(client), payload);
    } catch (error) {
      return this.failure(client, error, 'call:signal');
    }
  }
  private async authenticate(client: Socket) {
    const payload = await this.verifySessionToken(client.handshake.auth?.token);
    await client.join([`user:${payload.sub}`, `auth-session:${payload.sid}`]);
    client.data.userId = payload.sub;
    client.data.sessionId = payload.sid;
    client.data.expiresAt = payload.exp * 1000;
  }
  private async verifySessionToken(token: unknown) {
    if (typeof token !== 'string' || token.length > 2048) throw new Error('Unauthorized');
    const payload = await this.jwt.verifyAsync<AccessClaims>(token, {
      ...accessJwt,
      algorithms: ['HS256'],
      secret: process.env.JWT_SECRET,
    });
    const where = activeSession(payload);
    if (!where || !(await this.prisma.authSession.findFirst({ where, select: { id: true } })))
      throw new Error('Unauthorized');
    return payload;
  }
  sessionRevoked(sessionId: string) {
    const devices = this.server?.in(`auth-session:${sessionId}`);
    devices?.emit('session:revoked');
    devices?.disconnectSockets(true);
  }
  accountDeleted(userId: number) {
    this.revokeAccountSockets(userId, 'account:deleted');
  }
  disconnectAccount(userId: number) {
    this.revokeAccountSockets(userId, 'session:revoked');
  }
  private revokeAccountSockets(userId: number, event: 'account:deleted' | 'session:revoked') {
    this.calls.accountDeleted(userId);
    const devices = this.server?.in(`user:${userId}`);
    devices?.emit(event);
    devices?.disconnectSockets(true);
  }
  private userId(client: Socket): number {
    const data = client.data as { userId?: number; expiresAt?: number };
    if (!data.userId || !data.expiresAt || Date.now() >= data.expiresAt) {
      client.disconnect(true);
      throw new Error('Please reconnect with a valid session.');
    }
    return data.userId;
  }
  private async participant(client: Socket, chatId: number) {
    const userId = this.userId(client);
    if (
      !Number.isSafeInteger(chatId) ||
      chatId <= 0 ||
      !(await this.chatService.ensureParticipant(chatId, userId))
    )
      throw new Error('Not a participant');
    return userId;
  }
  private logSocketFailure(operation: string, error: unknown) {
    this.logs.record('error', 'socket.failed', 'socket', {
      operation,
      errorCode: operationalErrorCode(error),
    });
  }

  private failure(client: Socket, error: unknown, operation: string) {
    const isInternal = isInternalSocketError(error);
    if (isInternal) this.logSocketFailure(operation, error);
    const result = {
      message: error instanceof Error && !isInternal ? error.message : 'Chat request failed',
    };
    client.emit('error', result);
    return result;
  }
  @SubscribeMessage('notification:presence')
  notificationPresence(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { active: boolean; chatId: number | null },
  ) {
    try {
      const userId = this.userId(client);
      if (typeof payload?.active !== 'boolean') return;
      this.chatPresence.touch(userId);
      // Only a room joined through participant authorization can be considered open.
      const chatId =
        Number.isSafeInteger(payload.chatId) &&
        client.rooms.has(`chat:${payload.chatId}`)
          ? payload.chatId
          : null;
      this.presence.update(client.id, {
        userId,
        active: payload.active,
        chatId,
        expiresAt: (client.data as { expiresAt: number }).expiresAt,
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
  @SubscribeMessage('chat:list')
  async onGetAllChats(@ConnectedSocket() client: Socket) {
    try {
      const chats = await this.chatService.getAllUserChats(this.userId(client));
      client.emit('chat:list', chats);
      return chats;
    } catch (error) {
      return this.failure(client, error, 'chat:list');
    }
  }
  @SubscribeMessage('chat:join')
  async onJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number },
  ) {
    try {
      const userId = this.userId(client);
      const chatId = payload?.chatId;
      if (!Number.isSafeInteger(chatId) || chatId <= 0) throw new Error('Not a participant');
      const room = `chat:${chatId}`;
      // Keep socket admission ordered with membership removal.
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Chat" WHERE id = ${chatId} FOR SHARE`;
        if (!(await this.chatService.ensureParticipant(chatId, userId, tx)))
          throw new Error('Not a participant');
        await client.join(room);
        client.emit('chat:joined', { room, chatId });
        for (const entry of this.chatTyping.snapshot(chatId))
          client.emit('typing:start', entry);
        return { chatId };
      });
    } catch (error) {
      return this.failure(client, error, 'chat:join');
    }
  }
  @SubscribeMessage('chat:leave')
  async onLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number },
  ) {
    this.chatTyping.remove(client.id, payload?.chatId);
    await client.leave(`chat:${payload?.chatId}`);
    return { ok: true };
  }
  @SubscribeMessage('typing:list')
  async typingList(@ConnectedSocket() client: Socket) {
    try {
      const members = await this.prisma.chatParticipant.findMany({
        where: { userId: this.userId(client) },
        select: { chatId: true },
      });
      const entries = members.flatMap(({ chatId }) =>
        this.chatTyping.snapshot(chatId),
      );
      client.emit('typing:list', entries);
      return entries;
    } catch (error) {
      return this.failure(client, error, 'typing:list');
    }
  }
  @SubscribeMessage('chat:presence')
  async onPresence(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number },
  ) {
    try {
      const viewerId = await this.participant(client, payload?.chatId);
      const snapshot = await this.chatPresence.snapshot(payload.chatId, viewerId);
      client.emit('chat:presence', snapshot);
      return snapshot;
    } catch (error) {
      return this.failure(client, error, 'chat:presence');
    }
  }
  async broadcast(
    message: SentMessage & { replyToId?: number | null },
    onlyMentioned?: number[],
  ) {
    const room = `chat:${message.chatId}`;
    const hidden = await this.prisma.messageVisibility.findMany({
      where: { messageId: { in: [message.id, ...(message.replyToId == null ? [] : [message.replyToId])] } },
      select: { messageId: true, userId: true },
    });
    const excluded = hidden.filter((row) => row.messageId === message.id).map((row) => row.userId);
    const excludedRooms = excluded.map((userId) => `user:${userId}`);
    const hiddenReply = hidden.filter((row) => row.messageId === message.replyToId)
      .map((row) => `user:${row.userId}`);
    if (hiddenReply.length) {
      const sanitized = redactReply(message);
      for (const socket of await this.server.in(room).except(excludedRooms).fetchSockets()) {
        socket.emit('message:new', hiddenReply.some((userRoom) => socket.rooms.has(userRoom)) ? sanitized : message);
      }
    } else {
      this.server.to(room).except(excludedRooms).emit('message:new', message);
    }
    this.notifications.dispatch(this.server, message, excluded, onlyMentioned);
  }

  async messageEdited(
    message: SentMessage & { replyToId: number | null },
    users: number[],
    newlyMentioned: number[] = [],
  ) {
    const hidden = await this.prisma.messageVisibility.findMany({
      where: {
        userId: { in: users },
        messageId: { in: [message.id, ...(message.replyToId == null ? [] : [message.replyToId])] },
      },
      select: { userId: true, messageId: true },
    });
    const hiddenMessage = new Set(hidden.filter((row) => row.messageId === message.id).map((row) => row.userId));
    const hiddenReply = new Set(hidden.filter((row) => row.messageId === message.replyToId).map((row) => row.userId));
    for (const userId of users) {
      if (!hiddenMessage.has(userId))
        this.server?.to(`user:${userId}`).emit(
          'message:updated',
          hiddenReply.has(userId) ? redactReply(message) : message,
        );
    }
    this.notifyChatChanged(message.chatId, users);
    if (newlyMentioned.length && this.server)
      this.notifications.dispatch(this.server, message, [...hiddenMessage], newlyMentioned);
  }

  chatHidden(chatId: number, userId: number) {
    this.server?.to(`user:${userId}`).emit('chat:hidden', { chatId });
  }
  notifyChatChanged(chatId: number, userIds: number[]) {
    this.chatTyping.updateAudience(chatId, userIds);
    for (const userId of userIds)
      this.server?.to(`user:${userId}`).emit('chat:updated', { chatId });
  }
  inboxChanged(chatId: number, userId: number) {
    this.server?.to(`user:${userId}`).emit('chat:inbox-updated', { chatId });
  }
  chatDeleted(chatId: number, userIds: number[]) {
    this.calls.discardChat(chatId);
    for (const userId of userIds) this.removeChatMember(chatId, userId);
  }
  pinsChanged(chatId: number, userIds: number[]) {
    for (const userId of userIds)
      this.server?.to(`user:${userId}`).emit('message:pins', { chatId });
  }
  reactionsChanged(
    userIds: number[],
    payload: {
      chatId: number;
      messageId: number;
      reactionVersion: number;
      reactions: Prisma.MessageReactionGetPayload<{
        select: typeof reactionSelect;
      }>[];
    },
  ) {
    for (const userId of userIds)
      this.server?.to(`user:${userId}`).emit('message:reactions', payload);
  }
  messagesChanged(
    chatId: number,
    userIds: number[],
    event: string,
    payload: unknown,
  ) {
    for (const userId of userIds)
      this.server?.to(`user:${userId}`).emit(event, payload);
    this.notifyChatChanged(chatId, userIds);
  }
  removeChatMember(chatId: number, userId: number) {
    if (!this.server) return;
    this.chatTyping.removeMember(userId, chatId);
    this.server.to(`user:${userId}`).emit('chat:removed', { chatId });
    this.server.in(`user:${userId}`).socketsLeave(`chat:${chatId}`);
  }
  @SubscribeMessage('message:send')
  async onSend(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      chatId: number;
      content: string;
      attachmentId?: string;
      attachmentIds?: string[];
      replyToId?: number;
      replyToPhotoId?: string;
    },
  ) {
    try {
      const userId = await this.participant(client, payload?.chatId);
      if (
        (payload.attachmentId !== undefined &&
          typeof payload.attachmentId !== 'string') ||
        (payload.attachmentIds !== undefined &&
          (!Array.isArray(payload.attachmentIds) ||
            payload.attachmentId !== undefined))
      )
        throw new Error('Invalid attachments.');
      const msg = await this.chatService.createMessage(
        payload.chatId,
        userId,
        payload.content,
        payload.attachmentIds ?? payload.attachmentId,
        payload.replyToId,
        payload.replyToPhotoId,
      );
      await this.broadcast(msg);
      this.chatTyping.remove(client.id, payload.chatId);
      return msg;
    } catch (error) {
      return this.failure(client, error, 'message:send');
    }
  }
  @SubscribeMessage('message:view')
  async onView(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; messageIds: number[] },
  ) {
    try {
      const userId = await this.participant(client, payload?.chatId);
      if (!Array.isArray(payload.messageIds) || payload.messageIds.length > 100 ||
        payload.messageIds.some((id) => !Number.isSafeInteger(id) || id < 1 || id > 2147483647))
        throw new Error('Invalid message IDs');
      const { views, changed } = await this.chatService.recordChannelViews(userId, payload.chatId, payload.messageIds);
      if (changed.length) {
        const byPost = new Map(changed.map((entry) => [entry.postId, entry]));
        const copies = await this.prisma.message.findMany({
          where: { OR: [
            { id: { in: [...byPost.keys()] } },
            { channelPostId: { in: [...byPost.keys()] } },
          ] },
          select: { id: true, chatId: true, channelPostId: true, hiddenFor: { select: { userId: true } } },
        });
        const unrestricted = new Set<string>();
        for (const copy of copies) {
          const postId = copy.channelPostId ?? copy.id;
          const key = `${copy.chatId}:${postId}`;
          if (unrestricted.has(key)) continue;
          if (!copy.hiddenFor.length) unrestricted.add(key);
          this.server.to(`chat:${copy.chatId}`)
            .except(copy.hiddenFor.map(({ userId }) => `user:${userId}`))
            .emit('message:views', byPost.get(postId));
        }
      }
      return views;
    } catch (error) {
      return this.failure(client, error, 'message:view');
    }
  }

  @SubscribeMessage('message:read')
  async onRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; messageIds: number[] },
  ) {
    try {
      const userId = await this.participant(client, payload?.chatId);
      if (
        !Array.isArray(payload.messageIds) ||
        payload.messageIds.length > 1000 ||
        payload.messageIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
      )
        throw new Error('Invalid message IDs');
      const receipts = await this.chatService.markMessagesRead(
        userId,
        payload.messageIds,
        payload.chatId,
      );
      for (const receipt of receipts)
        this.server.to(`chat:${payload.chatId}`).emit('message:read', receipt);
      if (receipts.length) this.inboxChanged(payload.chatId, userId);
      return receipts;
    } catch (error) {
      return this.failure(client, error, 'message:read');
    }
  }
  @SubscribeMessage('message:read-through')
  async onReadThrough(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; throughMessageId: number },
  ) {
    try {
      const userId = await this.participant(client, payload?.chatId);
      const { receipts, unreadCount } =
        await this.chatService.markMessagesReadThrough(
          userId,
          payload.chatId,
          payload.throughMessageId,
        );
      for (const receipt of receipts)
        this.server.to(`chat:${payload.chatId}`).emit('message:read', receipt);
      if (receipts.length) this.inboxChanged(payload.chatId, userId);
      return { unreadCount };
    } catch (error) {
      return this.failure(client, error, 'message:read-through');
    }
  }

  @SubscribeMessage('typing:start')
  async onTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; username: string },
  ) {
    return this.typing(client, payload, 'typing:start');
  }
  @SubscribeMessage('typing:stop')
  async onTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { chatId: number; username: string },
  ) {
    return this.typing(client, payload, 'typing:stop');
  }
  private async typing(
    client: Socket,
    payload: { chatId: number; username: string },
    event: string,
  ) {
    try {
      const sequence =
        this.typingSequence.get(client) ?? new Map<number, number>();
      this.typingSequence.set(client, sequence);
      const version = (sequence.get(payload?.chatId) ?? 0) + 1;
      sequence.set(payload?.chatId, version);
      const userId = await this.participant(client, payload?.chatId);
      if (
        !client.connected ||
        !client.rooms.has(`chat:${payload.chatId}`) ||
        sequence.get(payload.chatId) !== version
      )
        return;
      if (event === 'typing:stop') {
        this.chatTyping.stop(client.id, payload.chatId);
        return { ok: true };
      }
      return await this.prisma.$transaction(async (tx) => {
        // A block and a typing start for either account must take effect in order.
        await lockChatAccounts(tx, [userId]);
        const chat = await requireWritableChat(tx, payload.chatId, userId);
        if (await directChatBlock(tx, chat, payload.chatId, userId))
          return { ok: false };
        const user = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            email: true,
            profile: { select: { firstname: true, lastname: true } },
          },
        });
        const members = await tx.chatParticipant.findMany({
          where: { chatId: payload.chatId },
          select: { userId: true },
        });
        if (
          !client.connected ||
          !client.rooms.has(`chat:${payload.chatId}`) ||
          sequence.get(payload.chatId) !== version
        )
          return;
        const username =
          [user.profile?.firstname, user.profile?.lastname]
            .filter(Boolean)
            .join(' ') ||
          user.email ||
          'Someone';
        this.chatTyping.start(
          client.id,
          payload.chatId,
          userId,
          username,
          members.map((member) => member.userId),
        );
        return { ok: true };
      });
    } catch (error) {
      return this.failure(client, error, event);
    }
  }
}
