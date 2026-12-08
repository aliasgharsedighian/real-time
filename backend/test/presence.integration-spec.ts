import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthTokenService } from '../src/modules/auth/token.service';
import request = require('supertest');
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { PresenceService } from '../src/modules/presence/presence.service';
import { PrismaClient } from '@prisma/client';
const { io } = require('../../frontend/node_modules/socket.io-client');

describe('last seen and typing over authenticated sockets', () => {
  let app: INestApplication,
    prisma: PrismaService,
    base: string,
    chatId: number,
    groupId: number;
  const ids: number[] = [],
    tokens: string[] = [],
    sockets: any[] = [];
  const accountUpdatedAt: Date[] = [];
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    prisma = app.get(PrismaService);
    for (let index = 0; index < 3; index++) {
      const user = await prisma.user.create({
        data: {
          email: `presence-${randomUUID()}@example.invalid`,
          profile: { create: { firstname: `Member${index}` } },
        },
      });
      ids.push(user.id);
      accountUpdatedAt.push(user.updatedAt);
      tokens.push((await app.get(AuthTokenService).signToken(user.id)).accessToken);
    }
    const chat = await prisma.chat.create({
      data: {
        participants: { create: ids.slice(0, 2).map((userId) => ({ userId })) },
      },
    });
    chatId = chat.id;
    const group = await prisma.chat.create({
      data: {
        isGroup: true,
        name: 'Presence group',
        participants: { create: ids.map((userId) => ({ userId })) },
      },
    });
    groupId = group.id;
  });
  afterAll(async () => {
    for (const client of sockets) client.disconnect();
    if (app) {
      await until(() =>
        ids.every((id) => !app.get(PresenceService).online(id)),
      );
      await app.get(PresenceService).onModuleDestroy();
    }
    if (app) await app.close();
    // Gateway shutdown flushes disconnect writes before removing disposable records.
    if (prisma) {
      const cleanup = new PrismaClient();
      await cleanup.chatParticipant.deleteMany({ where: { chatId: { in: [chatId, groupId] } } });
      await cleanup.chat.deleteMany({ where: { id: { in: [chatId, groupId] } } });
      await cleanup.profile.deleteMany({ where: { userId: { in: ids } } });
      await cleanup.user.deleteMany({ where: { id: { in: ids } } });
      await cleanup.$disconnect();
    }
  });
  async function connect(index: number) {
    const client = io(`${base}/chat`, {
      auth: { token: tokens[index] },
      transports: ['websocket'],
      forceNew: true,
    });
    sockets.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  }
  const ack = (client: any, event: string, payload: object) =>
    client.timeout(3000).emitWithAck(event, payload);
  async function until(check: () => boolean | Promise<boolean>) {
    const deadline = Date.now() + 4000;
    while (!(await check())) {
      if (Date.now() > deadline)
        throw new Error('Expected presence transition did not arrive');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  const profile = (index: number, data: object) =>
    request(base)
      .put('/api/v1/auth/update-profile')
      .auth(tokens[index], { type: 'bearer' })
      .send(data);
  it('authorizes snapshots, derives typing identity, and handles multiple tabs, leave and disconnect', async () => {
    const observer = await connect(0),
      member = await connect(1),
      tab = await connect(1),
      outsider = await connect(2);
    await ack(observer, 'chat:join', { chatId });
    await ack(member, 'chat:join', { chatId });
    const online = await ack(observer, 'chat:presence', { chatId });
    expect(
      online.users.find((user: any) => user.userId === ids[1]),
    ).toMatchObject({ online: true, lastSeenAt: null });
    expect((await ack(outsider, 'chat:presence', { chatId })).message).toBe(
      'Not a participant',
    );
    const starts: any[] = [],
      stops: any[] = [],
      changes: any[] = [];
    observer.on('typing:start', (data: any) => starts.push(data));
    observer.on('typing:stop', (data: any) => stops.push(data));
    observer.on('chat:presence', (data: any) => changes.push(...data.users));
    await ack(observer, 'chat:leave', { chatId });
    await ack(member, 'typing:start', {
      chatId,
      userId: ids[0],
      username: 'FORGED',
    });
    await until(() => starts.length > 0);
    expect(starts.at(-1)).toMatchObject({
      userId: ids[1],
      username: 'Member1',
    });
    expect(await ack(outsider, 'typing:list', {})).toEqual([]);
    expect(await ack(observer, 'typing:list', {})).toEqual([
      { chatId, userId: ids[1], username: 'Member1' },
    ]);
    // An observer arriving after typing began still sees the existing draft.
    await ack(observer, 'chat:leave', { chatId });
    starts.length = 0;
    await ack(observer, 'chat:join', { chatId });
    await until(() => starts.some((entry) => entry.userId === ids[1]));
    await ack(member, 'chat:leave', { chatId });
    await until(() => stops.length === 1);
    await ack(member, 'chat:join', { chatId });
    await ack(member, 'typing:start', { chatId });
    member.disconnect();
    await until(() => stops.length === 2);
    expect(
      (await ack(observer, 'chat:presence', { chatId })).users.find(
        (user: any) => user.userId === ids[1],
      ).online,
    ).toBe(true);
    tab.disconnect();
    await until(() =>
      changes.some((user) => user.userId === ids[1] && !user.online),
    );
    const offline = (
      await ack(observer, 'chat:presence', { chatId })
    ).users.find((user: any) => user.userId === ids[1]);
    expect(offline.online).toBe(false);
    expect(Date.now() - new Date(offline.lastSeenAt).getTime()).toBeLessThan(
      5000,
    );
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: ids[1] } }))
        .updatedAt,
    ).toEqual(accountUpdatedAt[1]);
  });
  it('hides connection changes and last seen while preserving typing', async () => {
    const observer = sockets[0];
    const presence = app.get(PresenceService);
    const privateView = { userId: ids[1], online: null, lastSeenAt: null, lastSeen: null };
    const changes: any[] = [];
    observer.on('chat:presence', (data: any) => {
      if (data.chatId === chatId && data.users.length === 1 && data.users[0].userId === ids[1])
        changes.push(data.users[0]);
    });
    const seen = async () => (await ack(observer, 'chat:presence', { chatId })).users
      .find((entry: { userId: number }) => entry.userId === ids[1]);
    await profile(1, { showLastSeen: 'false' }).expect(400);
    await profile(1, { showLastSeen: false }).expect(200);
    await until(() => changes.at(-1)?.online === null);
    expect(changes.at(-1)).toEqual(privateView);
    const self = await request(base)
      .get('/api/v1/auth/user-info')
      .auth(tokens[1], { type: 'bearer' })
      .expect(200);
    expect(self.body.data.profile.showLastSeen).toBe(false);
    const publicUser = await request(base)
      .get(`/api/v1/realtime/user/${ids[1]}`)
      .auth(tokens[0], { type: 'bearer' })
      .expect(200);
    expect(publicUser.body.data.lastSeenAt).toBeUndefined();
    expect(await seen()).toEqual(privateView);
    changes.length = 0;
    const member = await connect(1);
    await until(() => presence.online(ids[1]));
    await presence.onModuleDestroy();
    expect(await seen()).toEqual(privateView);
    expect(changes).toEqual([]);

    await ack(member, 'chat:join', { chatId });
    const seenByMember = async () => (await ack(member, 'chat:presence', { chatId })).users
      .find((entry: { userId: number }) => entry.userId === ids[0]);
    const maskedObserver = { ...privateView, userId: ids[0] };
    expect(await seenByMember()).toEqual(maskedObserver);

    const observerUpdates = jest.fn();
    member.on('chat:presence', (data: any) => {
      if (data.chatId === chatId && data.users.length === 1 && data.users[0].userId === ids[0])
        observerUpdates(data);
    });
    await profile(0, { showLastSeen: true }).expect(200);
    expect(await seenByMember()).toEqual(maskedObserver);
    expect(observerUpdates).not.toHaveBeenCalled();

    const refresh = () => new Promise((resolve) => member.once('chat:presence:refresh', resolve));
    const enabled = refresh();
    await profile(1, { showLastSeen: true }).expect(200);
    await enabled;
    expect(await seenByMember()).toMatchObject({ online: true });
    await until(() => changes.at(-1)?.online === true);

    const disabled = refresh();
    await profile(1, { showLastSeen: false }).expect(200);
    await disabled;
    expect(await seenByMember()).toEqual(maskedObserver);
    await until(() => changes.at(-1)?.online === null);
    changes.length = 0;

    const typing = new Promise((resolve) => observer.once('typing:start', resolve));
    await ack(member, 'typing:start', { chatId });
    await expect(typing).resolves.toMatchObject({ chatId, userId: ids[1] });
    member.disconnect();
    await until(() => !presence.online(ids[1]));
    await presence.onModuleDestroy();
    expect(await seen()).toEqual(privateView);
    expect(changes).toEqual([]);

    await profile(1, { showLastSeen: true }).expect(200);
    await until(() => !!changes.at(-1)?.lastSeenAt);
    expect(changes.at(-1)).toMatchObject({ online: false, lastSeenAt: expect.any(String) });
  });

  it('masks both sides in shared chats and live updates until the last block is removed', async () => {
    const first = sockets[0];
    const second = await connect(1);
    const observer = await connect(2);
    const updates = jest.fn();
    const peerUpdates = jest.fn();
    const observerUpdates = jest.fn();
    first.on('chat:presence', updates);
    second.on('chat:presence', peerUpdates);
    observer.on('chat:presence', observerUpdates);
    const path = (target: number) => `/api/v1/realtime/blocked-users/${ids[target]}`;
    const block = (actor: number, target: number) =>
      request(base).put(path(target)).auth(tokens[actor], { type: 'bearer' }).expect(200);
    const unblock = (actor: number, target: number) =>
      request(base).delete(path(target)).auth(tokens[actor], { type: 'bearer' }).expect(200);
    const masked = (userId: number) => ({ userId, online: false, lastSeenAt: null, lastSeen: 'long_ago' });
    const seen = async (viewer: any, room: number, userId: number) =>
      (await ack(viewer, 'chat:presence', { chatId: room })).users
        .find((entry: { userId: number }) => entry.userId === userId);

    await ack(first, 'chat:join', { chatId: groupId });
    await ack(second, 'chat:join', { chatId: groupId });
    await ack(observer, 'chat:join', { chatId: groupId });
    try {
      await block(0, 1);
      await until(() =>
        updates.mock.calls.some(([event]) => event.chatId === chatId && event.users[0]?.lastSeen === 'long_ago') &&
        peerUpdates.mock.calls.some(([event]) => event.chatId === groupId && event.users[0]?.lastSeen === 'long_ago'),
      );
      for (const room of [chatId, groupId]) {
        expect(await seen(first, room, ids[1])).toEqual(masked(ids[1]));
        expect(await seen(second, room, ids[0])).toEqual(masked(ids[0]));
      }
      expect(await seen(observer, groupId, ids[1])).toMatchObject({ online: true });

      updates.mockClear();
      observerUpdates.mockClear();
      await profile(1, { showLastSeen: true }).expect(200);
      await until(() => observerUpdates.mock.calls.length > 0);
      expect(updates).not.toHaveBeenCalled();

      await block(1, 0);
      await unblock(0, 1);
      expect(await seen(first, chatId, ids[1])).toEqual(masked(ids[1]));
      await unblock(1, 0);
      expect(await seen(first, chatId, ids[1])).toMatchObject({ online: true, lastSeen: null });
      expect(await seen(second, groupId, ids[0])).toMatchObject({ online: true, lastSeen: null });
    } finally {
      await unblock(0, 1);
      await unblock(1, 0);
      second.disconnect();
      observer.disconnect();
    }
  });

  it('rejects direct reactions and clears live and replayed direct typing until unblocked', async () => {
    const first = await connect(0);
    const second = await connect(1);
    const message = await prisma.message.create({
      data: { chatId, senderId: ids[0], content: 'Direct reaction target' },
    });
    const react = (actor: number, emoji: string | null) =>
      request(base)
        .put(`/api/v1/realtime/chats/${chatId}/messages/${message.id}/reaction`)
        .auth(tokens[actor], { type: 'bearer' })
        .send({ emoji });
    const blockPath = `/api/v1/realtime/blocked-users/${ids[1]}`;
    const unblock = () =>
      request(base).delete(blockPath).auth(tokens[0], { type: 'bearer' }).expect(200);
    const stops = jest.fn();
    const starts = jest.fn();
    const reactions = jest.fn();
    first.on('typing:stop', stops);

    try {
      for (const client of [first, second]) {
        await ack(client, 'chat:join', { chatId });
        expect(await ack(client, 'typing:start', { chatId })).toEqual({ ok: true });
      }
      await ack(second, 'chat:join', { chatId: groupId });
      expect(await ack(second, 'typing:start', { chatId: groupId })).toEqual({ ok: true });
      const { body } = await react(1, '👍').expect(200);

      await request(base).put(blockPath).auth(tokens[0], { type: 'bearer' }).expect(200);
      await until(() => stops.mock.calls.length === 2);
      expect(stops.mock.calls.map(([entry]) => entry.userId)).toEqual(expect.arrayContaining(ids.slice(0, 2)));
      first.on('typing:start', starts);
      first.on('message:reactions', reactions);

      await react(0, '🔥').expect(403);
      await react(1, '🔥').expect(403);
      await react(1, null).expect(403);
      expect(await prisma.message.findUniqueOrThrow({ where: { id: message.id } }))
        .toMatchObject({ reactionVersion: body.data.reactionVersion });
      expect(reactions).not.toHaveBeenCalled();
      for (const client of [first, second]) {
        expect(await ack(client, 'typing:start', { chatId })).toEqual({ ok: false });
        await ack(client, 'chat:join', { chatId });
        expect(await ack(client, 'typing:list', {})).toEqual([
          expect.objectContaining({ chatId: groupId, userId: ids[1] }),
        ]);
      }
      expect(starts).not.toHaveBeenCalled();

      await unblock();
      await react(1, '🔥').expect(200);
      expect(await ack(second, 'typing:start', { chatId })).toEqual({ ok: true });
      await until(() => starts.mock.calls.length === 1);
      expect(starts).toHaveBeenCalledWith(expect.objectContaining({ chatId, userId: ids[1] }));
    } finally {
      await unblock();
      await prisma.message.delete({ where: { id: message.id } });
      first.disconnect();
      second.disconnect();
    }
  });
});
