import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthTokenService } from '../src/modules/auth/token.service';
import request = require('supertest');
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { FirebasePushService } from '../src/modules/notifications/firebase-push.service';
import { setupApiDocumentation } from '../src/documentation/setup';
const { io } = require('../../frontend/node_modules/socket.io-client');

// Real PostgreSQL, HTTP and sockets; only Google's delivery transport is replaced.
describe('message notification integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  const ids: number[] = [],
    tokens: string[] = [],
    chatIds: number[] = [];
  const sockets: any[] = [];
  const sent: any[] = [];
  const send = jest.fn(async (message: any) => {
    sent.push(message);
    return { responses: message.tokens.map(() => ({ success: true })) };
  });
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FirebasePushService)
      .useValue({ configured: true, send })
      .compile();
    app = module.createNestApplication();
    setupApiDocumentation(app);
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
    for (let i = 0; i < 3; i++) {
      const user = await prisma.user.create({
        data: {
          email: `notification-${randomUUID()}@example.invalid`,
          profile: { create: { firstname: `Member ${i}` } },
        },
      });
      ids.push(user.id);
      tokens.push((await app.get(AuthTokenService).signToken(user.id)).accessToken);
    }
    for (const isGroup of [false, true]) {
      const chat = await prisma.chat.create({
        data: {
          isGroup,
          name: isGroup ? 'Notification test group' : null,
          participants: {
            create: ids.slice(0, isGroup ? 3 : 2).map((userId) => ({ userId })),
          },
        },
      });
      chatIds.push(chat.id);
    }
  });
  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (prisma) {
      await prisma.uploadFile.deleteMany({
        where: { chatId: { in: chatIds } },
      });
      await prisma.message.deleteMany({ where: { chatId: { in: chatIds } } });
      await prisma.chatParticipant.deleteMany({
        where: { chatId: { in: chatIds } },
      });
      await prisma.chat.deleteMany({ where: { id: { in: chatIds } } });
      await prisma.profile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  });
  const http = (index: number) => ({
    put: (path: string, data: object) =>
      request(base)
        .put(`/api/v1/${path}`)
        .auth(tokens[index], { type: 'bearer' })
        .send(data),
    delete: (path: string) =>
      request(base)
        .delete(`/api/v1/${path}`)
        .auth(tokens[index], { type: 'bearer' }),
  });
  async function socket(index: number) {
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
  async function until(check: () => boolean) {
    const deadline = Date.now() + 3000;
    while (!check()) {
      if (Date.now() > deadline) throw new Error('Notification did not arrive');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  const device = randomUUID();
  it('authenticates registration, transfers rotated browser tokens, and scopes deletion to the owner', async () => {
    await request(base)
      .put('/api/v1/notifications/subscription')
      .send({ installationId: device, token: 'test-notification-token-long' })
      .expect(401);
    await http(1)
      .put('notifications/subscription', {
        installationId: device,
        token: 'test-notification-token-long',
      })
      .expect(200);
    await http(0).delete(`notifications/subscription/${device}`).expect(200);
    expect(
      await prisma.pushSubscription.count({
        where: { installationId: device },
      }),
    ).toBe(1);
    await http(0)
      .put('notifications/subscription', {
        installationId: device,
        token: 'test-rotated-token-long-value',
      })
      .expect(200);
    expect(
      (
        await prisma.pushSubscription.findUniqueOrThrow({
          where: { installationId: device },
        })
      ).userId,
    ).toBe(ids[0]);
    await http(1)
      .put('notifications/subscription', {
        installationId: device,
        token: 'test-notification-token-long',
      })
      .expect(200);
    await http(2)
      .put('notifications/subscription', {
        installationId: randomUUID(),
        token: 'test-offline-third-user-token',
      })
      .expect(200);
    await http(1)
      .put('notifications/subscription', {
        installationId: 'bad',
        token: 'short',
      })
      .expect(400);
  });
  it.each([false, true])(
    'applies all three states for a %s group conversation and handles captions/media',
    async (group) => {
      const chatId = chatIds[group ? 1 : 0];
      const sender = await socket(0),
        recipient = await socket(1),
        extraTab = await socket(1);
      const banners: any[] = [],
        duplicates: any[] = [];
      recipient.on('notification:new', (data: any) => banners.push(data));
      extraTab.on('notification:new', (data: any) => duplicates.push(data));
      const ack = (client: any, event: string, payload: unknown) =>
        client.timeout(3000).emitWithAck(event, payload);
      // Other page: one selected active tab receives the banner, independent of FCM.
      await ack(recipient, 'notification:presence', {
        active: true,
        chatId: null,
      });
      const first = await ack(sender, 'message:send', {
        chatId,
        content: 'Hello outside chat',
      });
      expect(first.id).toBeGreaterThan(0);
      await until(() => banners.length === 1);
      expect(banners[0]).toMatchObject({
        chatId: String(chatId),
        recipientId: String(ids[1]),
        senderName: 'Member 0',
      });
      expect(duplicates).toHaveLength(0);
      // The same chat in another active tab silences banners AND push for that user.
      await ack(extraTab, 'chat:join', { chatId });
      await ack(extraTab, 'notification:presence', { active: true, chatId });
      const baseline = sent.length;
      await ack(sender, 'message:send', {
        chatId,
        content: 'Already reading this chat',
      });
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(banners).toHaveLength(1);
      expect(
        sent.slice(baseline).some((m) => m.data.recipientId === String(ids[1])),
      ).toBe(false);
      // Hidden tab holding the room must receive browser push, with typed media labels.
      await ack(recipient, 'notification:presence', {
        active: false,
        chatId: null,
      });
      await ack(extraTab, 'notification:presence', { active: false, chatId });
      for (const [kind, label] of [
        ['IMAGE', 'Photo'],
        ['VIDEO', 'Video'],
        ['AUDIO', 'Voice message'],
      ]) {
        const file = await prisma.uploadFile.create({
          data: {
            storageKey: randomUUID(),
            kind,
            mimeType:
              kind === 'IMAGE'
                ? 'image/png'
                : kind === 'VIDEO'
                  ? 'video/mp4'
                  : 'audio/webm',
            size: 100,
            width: 1,
            height: 1,
            chatId,
            ownerId: ids[0],
          },
        });
        const count = sent.length;
        const message = await ack(sender, 'message:send', {
          chatId,
          content: 'Caption',
          attachmentId: file.id,
        });
        await until(() =>
          sent
            .slice(count)
            .some(
              (m) =>
                m.data.messageId === String(message.id) &&
                m.data.recipientId === String(ids[1]),
            ),
        );
        const push = sent
          .slice(count)
          .find((m) => m.data.recipientId === String(ids[1]));
        expect(push.data.body).toContain(`${label} · Caption`);
        expect(push.data.mediaKind).toBe(kind);
        expect(push.notification).toBeUndefined(); // no automatic OS notification bypassing our policy
        expect(JSON.stringify(push)).not.toContain(file.storageKey);
      }
      sender.disconnect();
      recipient.disconnect();
      extraTab.disconnect();
    },
  );
  it('switches to a socket banner if the recipient opens the app during the push lookup', async () => {
    const chatId = chatIds[0];
    const sender = await socket(0);
    const recipient = await socket(1);
    const banner = jest.fn();
    recipient.on('notification:new', banner);
    let completeLookup!: () => void;
    const pending = new Promise<[]>((resolve) => {
      completeLookup = () => resolve([]);
    });
    const lookup = jest
      .spyOn(prisma.pushSubscription, 'findMany')
      .mockImplementationOnce(() => pending as never);
    const baseline = sent.length;
    try {
      const message = await sender.timeout(3000).emitWithAck('message:send', {
        chatId,
        content: 'Opened app during push lookup',
      });
      await until(() => lookup.mock.calls.length > 0);
      await recipient.timeout(3000).emitWithAck('notification:presence', {
        active: true,
        chatId: null,
      });
      completeLookup();
      await until(() => banner.mock.calls.length > 0);
      expect(banner).toHaveBeenCalledWith(
        expect.objectContaining({ messageId: String(message.id) }),
      );
      expect(sent).toHaveLength(baseline);
    } finally {
      completeLookup();
      lookup.mockRestore();
      sender.disconnect();
      recipient.disconnect();
    }
  });

  it('blocks direct sends and forwards and suppresses group delivery only for the blocking member', async () => {
    const [directId, groupId] = chatIds;
    const sender = await socket(0);
    const blocker = await socket(1);
    const member = await socket(2);
    const blockedPath = `realtime/blocked-users/${ids[0]}`;
    const history = (index: number, chatId: number) =>
      request(base).get(`/api/v1/realtime/polling/${chatId}`)
        .auth(tokens[index], { type: 'bearer' }).expect(200);
    const sendMessage = (chatId: number, content: string) =>
      sender.timeout(3000).emitWithAck('message:send', { chatId, content });
    const blockerMessages = jest.fn();
    const blockerUpdates = jest.fn();
    const blockerBanners = jest.fn();
    const memberMessages = jest.fn();
    blocker.on('message:new', blockerMessages);
    blocker.on('chat:updated', blockerUpdates);
    blocker.on('notification:new', blockerBanners);
    member.on('message:new', memberMessages);
    try {
      await http(1).put(blockedPath, {}).expect(200);
      await http(1).put(blockedPath, {}).expect(200);
      const { body } = await request(base).get('/api/v1/realtime/blocked-users')
        .auth(tokens[1], { type: 'bearer' }).expect(200);
      expect(body.data.map(({ id }: { id: number }) => id)).toEqual([ids[0]]);
      expect(body.data[0].profile).toEqual({ firstname: 'Member 0', lastname: null, avatarId: null });
      expect(await sendMessage(directId, 'Blocked direct message')).toEqual({
        message: 'This user has blocked you.',
      });
      expect(await blocker.timeout(3000).emitWithAck('message:send', {
        chatId: directId, content: 'Message from the blocker',
      })).toEqual({ message: 'You blocked this user. Unblock them to send messages.' });
      await request(base).post('/api/v1/realtime/polling')
        .auth(tokens[0], { type: 'bearer' })
        .send({ chatId: directId, content: 'Blocked REST message' }).expect(403);

      await blocker.timeout(3000).emitWithAck('chat:join', { chatId: groupId });
      await member.timeout(3000).emitWithAck('chat:join', { chatId: groupId });
      const message = await sendMessage(groupId, 'Hidden from one group member');
      await until(() => memberMessages.mock.calls.length > 0);
      await until(() => sent.some(({ data }) =>
        data.messageId === String(message.id) && data.recipientId === String(ids[2])));
      expect(memberMessages).toHaveBeenCalledWith(expect.objectContaining({ id: message.id }));
      expect(blockerMessages).not.toHaveBeenCalled();
      expect(blockerBanners).not.toHaveBeenCalled();
      expect(blockerUpdates).not.toHaveBeenCalledWith({ chatId: groupId, messageId: message.id });
      expect(sent.some(({ data }) =>
        data.messageId === String(message.id) && data.recipientId === String(ids[1]))).toBe(false);
      expect((await history(1, groupId)).body.data.chats)
        .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: message.id })]));
      expect((await history(2, groupId)).body.data.chats)
        .toEqual(expect.arrayContaining([expect.objectContaining({ id: message.id })]));
      await request(base).post(`/api/v1/realtime/chats/${groupId}/forward`)
        .auth(tokens[0], { type: 'bearer' })
        .send({ targetChatId: directId, messageIds: [message.id] }).expect(403);

      const created = await request(base).post('/api/v1/realtime/polling/create-chat')
        .auth(tokens[0], { type: 'bearer' })
        .send({ participant: [ids[1], ids[2]], isGroup: true, name: 'Blocked initial message', firstMessage: 'Hidden first message' })
        .expect(201);
      chatIds.push(created.body.data.id);
      expect((await history(1, created.body.data.id)).body.data.chats).toEqual([]);
      expect((await history(2, created.body.data.id)).body.data.chats)
        .toEqual([expect.objectContaining({ content: 'Hidden first message' })]);

      await http(1).delete(blockedPath).expect(200);
      expect(await sendMessage(directId, 'Direct message after unblocking'))
        .toEqual(expect.objectContaining({ id: expect.any(Number) }));
      const visible = await sendMessage(groupId, 'Group message after unblocking');
      await until(() => blockerMessages.mock.calls.length > 0);
      expect(blockerMessages).toHaveBeenCalledWith(expect.objectContaining({ id: visible.id }));
      expect((await history(1, groupId)).body.data.chats)
        .not.toEqual(expect.arrayContaining([expect.objectContaining({ id: message.id })]));
    } finally {
      await http(1).delete(blockedPath).expect(200);
      sender.disconnect();
      blocker.disconnect();
      member.disconnect();
    }
  });

  it('documents the authenticated block routes and their response schema', async () => {
    const { body } = await request(base).get('/v1/documentations/openapi.json').expect(200);
    const list = body.paths['/api/v1/realtime/blocked-users'].get;
    expect(list.security).toContainEqual({ bearer: [] });
    expect(list.responses['200'].content['application/json'].schema.properties.data.items)
      .toEqual({ $ref: '#/components/schemas/BlockedUser' });
    const actions = body.paths['/api/v1/realtime/blocked-users/{id}'];
    for (const action of [actions.put, actions.delete]) {
      expect(action.parameters).toContainEqual(expect.objectContaining({ name: 'id', in: 'path', required: true }));
      expect(action.security).toContainEqual({ bearer: [] });
      expect(action.responses['200']).toBeDefined();
      expect(action.responses['401']).toBeDefined();
    }
    expect(actions.put.summary).toContain('clears direct typing');
    const reaction = body.paths['/api/v1/realtime/chats/{id}/messages/{messageId}/reaction'].put;
    expect(reaction.summary).toContain('A direct block in either direction');
    expect(reaction.responses['403']).toBeDefined();
  });

  it('keeps unread updates when a recipient mutes foreground and background notifications', async () => {
    const chatId = chatIds[0];
    const sender = await socket(0);
    const recipient = await socket(1);
    const banners = jest.fn();
    const inboxUpdates = jest.fn();
    recipient.on('notification:new', banners);
    recipient.on('chat:updated', inboxUpdates);
    const mute = (muted: boolean) =>
      request(base)
        .patch(`/api/v1/realtime/chats/${chatId}/mute`)
        .auth(tokens[1], { type: 'bearer' })
        .send({ muted })
        .expect(200);
    try {
      await mute(true);
      const baseline = sent.length;
      for (const active of [true, false]) {
        inboxUpdates.mockClear();
        await recipient.timeout(3000).emitWithAck('notification:presence', {
          active,
          chatId: null,
        });
        const message = await sender.timeout(3000).emitWithAck('message:send', {
          chatId,
          content: 'Muted but unread',
        });
        expect(message.id).toBeGreaterThan(0);
        await until(() => inboxUpdates.mock.calls.length > 0);
        expect(inboxUpdates).toHaveBeenCalledWith({ chatId, messageId: message.id });
      }
      expect(banners).not.toHaveBeenCalled();
      expect(sent).toHaveLength(baseline);
    } finally {
      sender.disconnect();
      recipient.disconnect();
      await mute(false);
    }
  });

  it('REST sends use the same pipeline, and Firebase failure cannot reject a saved message', async () => {
    send.mockRejectedValueOnce(new Error('Google blocked'));
    const response = await request(base)
      .post('/api/v1/realtime/polling')
      .auth(tokens[0], { type: 'bearer' })
      .send({ chatId: chatIds[0], content: 'HTTP survives Firebase failure' })
      .expect(201);
    expect(response.body.data.id).toBeGreaterThan(0);
    expect(
      await prisma.message.findUnique({ where: { id: response.body.data.id } }),
    ).not.toBeNull();
  });
});
