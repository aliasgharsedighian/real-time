import {
  operationalErrorCode,
  OperationalLogs,
} from '../../libs/operational-logs/operational-logs.service';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Server } from 'socket.io';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { canViewChatRoster } from '../../gateway/chat/chat-access';

function hiddenPresence(userId: number) {
  return { userId, online: false, lastSeenAt: null, lastSeen: 'long_ago' as const };
}

export function presenceView(
  user: {
    id: number;
    lastSeenAt: Date | null;
    profile: { showLastSeen: boolean } | null;
  },
  online: boolean,
  viewerSharesPresence = true,
) {
  if (!viewerSharesPresence || user.profile?.showLastSeen === false)
    return { userId: user.id, online: null, lastSeenAt: null, lastSeen: null };
  return {
    userId: user.id,
    online,
    lastSeenAt: online ? null : (user.lastSeenAt?.toISOString() ?? null),
    lastSeen: null,
  };
}

@Injectable()
export class PresenceService implements OnModuleDestroy {
  server?: Server;
  private readonly sockets = new Map<string, number>();
  private readonly pending = new Map<number, Promise<void>>();
  private readonly touched = new Map<number, number>();
  constructor(
    private readonly prisma: PrismaService,
    private readonly logs: OperationalLogs,
  ) {}
  async onModuleDestroy() {
    await Promise.all(this.pending.values());
  }

  online(userId: number) {
    return [...this.sockets.values()].includes(userId);
  }
  onlineCount() {
    return new Set(this.sockets.values()).size;
  }
  connect(socketId: string, userId: number) {
    const wasOnline = this.online(userId);
    this.sockets.set(socketId, userId);
    return wasOnline ? Promise.resolve() : this.changed(userId);
  }
  disconnect(socketId: string) {
    const userId = this.sockets.get(socketId);
    this.sockets.delete(socketId);
    if (userId && !this.online(userId)) this.touched.delete(userId);
    return userId && !this.online(userId)
      ? this.changed(userId)
      : Promise.resolve();
  }
  touch(userId: number) {
    const now = Date.now();
    if (now - (this.touched.get(userId) ?? 0) < 30_000) return;
    this.touched.set(userId, now);
    // Heartbeats bound the persisted age if a process or device stops abruptly.
    // Preserve User.updatedAt: public contact responses expose it, so changing it
    // on presence writes would reveal a private last seen through another field.
    void this.prisma
      .$executeRaw`UPDATE "User" SET "lastSeenAt" = ${new Date(now)}
        WHERE "id" = ${userId} AND "deletedAt" IS NULL AND ("lastSeenAt" IS NULL OR "lastSeenAt" < ${new Date(now)})`.catch(
      (error: unknown) =>
        this.logs.record('warn', 'presence.heartbeat_failed', 'presence', {
          errorCode: operationalErrorCode(error),
        }),
    );
  }
  private changed(userId: number) {
    // Serialize writes and events across fast disconnect/reconnect and multiple tabs.
    const task = (this.pending.get(userId) ?? Promise.resolve())
      .then(async () => {
        await this.prisma
          .$executeRaw`UPDATE "User" SET "lastSeenAt" = ${new Date()} WHERE "id" = ${userId} AND "deletedAt" IS NULL`;
        await this.publish(userId, { connectionChanged: true });
      })
      .catch((error: unknown) => {
        this.logs.record('error', 'presence.update_failed', 'presence', {
          errorCode: operationalErrorCode(error),
        });
      });
    this.pending.set(userId, task);
    void task.then(() => {
      if (this.pending.get(userId) === task) this.pending.delete(userId);
    });
    return task;
  }
  private async blockedPeers(userId: number) {
    const blocks = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return new Set(blocks.map(({ blockerId, blockedId }) =>
      blockerId === userId ? blockedId : blockerId,
    ));
  }

  async snapshot(chatId: number, viewerId: number) {
    const blocked = await this.blockedPeers(viewerId);
    const members = await this.prisma.chatParticipant.findMany({
      where: { chatId, user: { deletedAt: null } },
      select: {
        role: true,
        chat: { select: { channelVisibility: true } },
        user: {
          select: {
            id: true,
            lastSeenAt: true,
            profile: { select: { showLastSeen: true } },
          },
        },
      },
    });
    const viewer = members.find(({ user }) => user.id === viewerId);
    if (!viewer || !canViewChatRoster(viewer.chat?.channelVisibility, viewer.role))
      return { chatId, users: [] };
    const viewerSharesPresence = !!viewer && viewer.user.profile?.showLastSeen !== false;
    return {
      chatId,
      users: members.map(({ user }) =>
        blocked.has(user.id)
          ? hiddenPresence(user.id)
          : presenceView(user, this.online(user.id), viewerSharesPresence),
      ),
    };
  }

  refreshViewer(userId: number) {
    this.server?.to(`user:${userId}`).emit('chat:presence:refresh');
  }

  async refreshBlockPair(blockerId: number, blockedId: number) {
    try {
      await Promise.all([
        this.publish(blockerId, { viewerId: blockedId }),
        this.publish(blockedId, { viewerId: blockerId }),
      ]);
    } catch (error) {
      this.logs.record('warn', 'presence.block_refresh_failed', 'presence', {
        errorCode: operationalErrorCode(error),
      });
    }
  }

  async publish(
    userId: number,
    { viewerId, connectionChanged = false }: { viewerId?: number; connectionChanged?: boolean } = {},
  ) {
    if (!this.server) return;
    const blocked = await this.blockedPeers(userId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        lastSeenAt: true,
        profile: { select: { showLastSeen: true } },
        chats: {
          where: viewerId === undefined ? undefined : {
            chat: { participants: { some: { userId: viewerId } } },
          },
          select: {
            chatId: true,
            chat: {
              select: {
                channelVisibility: true,
                participants: {
                  where: {
                    OR: [
                      { user: { profile: { is: { showLastSeen: false } } } },
                      { role: 'MEMBER', chat: { channelVisibility: { not: null } } },
                    ],
                  },
                  select: { userId: true, role: true },
                },
              },
            },
          },
        },
      },
    });
    if (!user?.chats.length) return;
    const view = presenceView(user, this.online(userId));
    // Even a masked event would reveal when the user's connection changed.
    if (connectionChanged && view.online === null) return;
    if (viewerId !== undefined) {
      for (const { chatId, chat } of user.chats) {
        const excludedViewer = chat.participants.find(({ userId }) => userId === viewerId);
        if (excludedViewer && !canViewChatRoster(chat.channelVisibility, excludedViewer.role))
          continue;
        const viewerSharesPresence = !excludedViewer;
        const peerView = blocked.has(viewerId)
          ? hiddenPresence(userId)
          : presenceView(user, this.online(userId), viewerSharesPresence);
        this.server.to(`user:${viewerId}`).emit('chat:presence', { chatId, users: [peerView] });
      }
      return;
    }
    const excludedRooms = [...blocked].map((id) => `user:${id}`);
    for (const { chatId, chat } of user.chats) {
      this.server
        .to(`chat:${chatId}`)
        .except([...excludedRooms, ...chat.participants.map(({ userId }) => `user:${userId}`)])
        .emit('chat:presence', { chatId, users: [view] });
    }
  }
}
