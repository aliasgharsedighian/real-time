import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthTokenService } from '../src/modules/auth/token.service';
import request = require('supertest');
import type sharpType from 'sharp';
import { FilesUploadService } from '../src/modules/files-upload/files-upload.service';
import { CallsService } from '../src/gateway/chat/calls.service';
import { AppModule } from '../src/app.module';
import { setupApiDocumentation } from '../src/documentation/setup';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { mkdtemp, rm, access, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { io } = require('../../frontend/node_modules/socket.io-client');

const sharp: typeof sharpType = require('sharp');

describe('message actions with PostgreSQL, HTTP authentication and Socket.IO', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  let directory: string;
  const ids: number[] = [];
  const usernames: string[] = [];
  const tokens: string[] = [];
  const chatIds: number[] = [];
  const sockets: any[] = [];
  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'batgram-groups-'));
    process.env.UPLOAD_DIR = directory;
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
    setupApiDocumentation(app);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    prisma = app.get(PrismaService);
    for (let i = 0; i < 4; i++) {
      const user = await prisma.user.create({
        data: {
          email: `groups-${Date.now()}-${i}@example.invalid`,
          username: `member_${Date.now()}_${i}`,
          profile: { create: { firstname: `Member ${i}` } },
        },
      });
      ids.push(user.id);
      usernames.push(user.username!);
      tokens.push((await app.get(AuthTokenService).signToken(user.id)).accessToken);
    }
  });
  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (prisma) {
      const savedChats = await prisma.chat.findMany({
        where: { savedOwnerId: { in: ids } },
        select: { id: true },
      });
      chatIds.push(...savedChats.map((chat) => chat.id));
      await prisma.uploadFile.deleteMany({
        where: { chatId: { in: chatIds } },
      });
      await prisma.message.deleteMany({ where: { chatId: { in: chatIds } } });
      await prisma.savedChatAnimation.deleteMany({ where: { userId: { in: ids } } });
      await prisma.chatAnimation.deleteMany({ where: { ownerId: { in: ids } } });
      await prisma.chatParticipant.deleteMany({
        where: { chatId: { in: chatIds } },
      });
      await prisma.chat.deleteMany({ where: { id: { in: chatIds } } });
      await prisma.profile.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
    if (directory) await rm(directory, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
  });
  function http(index = 0) {
    return {
      get: (path: string) =>
        request(base)
          .get(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' }),
      post: (path: string) =>
        request(base)
          .post(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' }),
      put: (path: string) =>
        request(base)
          .put(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' }),
      patch: (path: string) =>
        request(base)
          .patch(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' }),
      delete: (path: string) =>
        request(base)
          .delete(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' }),
    };
  }
  async function socket(index: number, token = tokens[index]) {
    const client = io(`${base}/chat`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  }
  function once(client: any, event: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Missing ${event}`)),
        5000,
      );
      client.once(event, (data: any) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  }
  async function create(data: object) {
    const result = await http()
      .post('polling/create-chat')
      .send(data)
      .expect(201);
    chatIds.push(result.body.data.id);
    return result.body.data;
  }

  it('hides an incoming message and chat only for the requesting account', async () => {
    const chat = await create({ participant: [ids[1]], firstMessage: 'Private visibility marker' });
    const author = await socket(0);
    const recipient = await socket(1);
    const otherDevice = await socket(1);
    const original = await prisma.message.findFirstOrThrow({ where: { chatId: chat.id } });
    const image = await request(base)
      .post(`/api/v1/files/chats/${chat.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .attach('file', await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#fff' },
      }).png().toBuffer(), 'visibility.png')
      .expect(201);
    await prisma.uploadFile.update({
      where: { id: image.body.id },
      data: { messageId: original.id },
    });
    const file = `/api/v1/files/${image.body.id}/content`;
    await http(1).delete(`chats/${chat.id}/messages`)
      .send({ messageIds: [original.id] }).expect(400);
    const retained = await author.emitWithAck('message:send', {
      chatId: chat.id, content: 'Retained reply', replyToId: original.id,
    });
    const deleted = once(otherDevice, 'message:deleted');
    const authorEvents: unknown[] = [];
    author.on('message:deleted', (event: unknown) => authorEvents.push(event));
    await http(1).delete(`chats/${chat.id}/messages`)
      .send({ scope: 'me', messageIds: [original.id] }).expect(200);
    expect(await deleted).toEqual({ chatId: chat.id, messageIds: [original.id] });
    expect(await prisma.message.findUnique({ where: { id: original.id } })).not.toBeNull();
    const recipientHistory = (await http(1).get(`polling/${chat.id}`).expect(200)).body.data;
    expect(recipientHistory.chats.map((message: any) => message.id)).toEqual([retained.id]);
    expect(recipientHistory.chats[0].replyTo).toBeNull();
    expect((await http(0).get(`polling/${chat.id}`).expect(200)).body.data.chats).toHaveLength(2);
    const search = await http(1).get(`polling/${chat.id}/search`).query({ q: 'visibility' }).expect(200);
    expect(search.body.data.messages).toEqual([]);
    await request(base).get(file).auth(tokens[0], { type: 'bearer' }).expect(200);
    await request(base).get(file).auth(tokens[1], { type: 'bearer' }).expect(404);
    const [authorShared, recipientShared] = await Promise.all([
      http(0).get(`polling/${chat.id}/shared`).expect(200),
      http(1).get(`polling/${chat.id}/shared`).expect(200),
    ]);
    expect(authorShared.body.data.counts.IMAGE).toBe(1);
    expect(recipientShared.body.data.counts.IMAGE).toBe(0);


    await recipient.emitWithAck('chat:join', { chatId: chat.id });
    const liveReply = once(recipient, 'message:new');
    await author.emitWithAck('message:send', {
      chatId: chat.id, content: 'Another reply', replyToId: original.id,
    });
    expect((await liveReply).replyTo).toBeNull();
    expect(authorEvents).toEqual([]);

    const hidden = once(otherDevice, 'chat:hidden');
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'me' }).expect(200);
    expect(await hidden).toEqual({ chatId: chat.id });
    const chatList = async (client: any) => client.emitWithAck('chat:list');
    expect((await chatList(recipient)).some((entry: any) => entry.id === chat.id)).toBe(false);
    expect((await chatList(author)).some((entry: any) => entry.id === chat.id)).toBe(true);
    expect((await http(1).get(`polling/${chat.id}`).expect(200)).body.data.chats).toEqual([]);
    const next = await author.emitWithAck('message:send', { chatId: chat.id, content: 'New history' });
    const reappeared = (await chatList(recipient)).find((entry: any) => entry.id === chat.id);
    expect(reappeared.messages[0].id).toBe(next.id);
    expect((await http(1).get(`polling/${chat.id}`).expect(200)).body.data.chats.map((m: any) => m.id)).toEqual([next.id]);

    await http(1).delete(`chats/${chat.id}/messages`)
      .send({ scope: 'everyone', messageIds: [next.id] }).expect(200);
    expect(await prisma.message.findUnique({ where: { id: next.id } })).toBeNull();
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
  });

  it('enforces group-wide deletion permissions atomically across a mixed selection', async () => {
    const chat = await create({ isGroup: true, name: 'Group scope test', participant: [ids[1]] });
    const owner = await socket(0);
    const member = await socket(1);
    const first = await owner.emitWithAck('message:send', { chatId: chat.id, content: 'Owner message' });
    const second = await member.emitWithAck('message:send', { chatId: chat.id, content: 'Member message' });
    const path = `chats/${chat.id}/messages`;
    await http(1).delete(path).send({ scope: 'everyone', messageIds: [first.id, second.id] }).expect(403);
    expect(await prisma.message.count({ where: { id: { in: [first.id, second.id] } } })).toBe(2);
    await http(1).delete(path).send({ scope: 'me', messageIds: [first.id] }).expect(200);
    await http(1).delete(path).send({ scope: 'everyone', messageIds: [second.id] }).expect(200);
    const third = await member.emitWithAck('message:send', { chatId: chat.id, content: 'Another member message' });
    await http(0).delete(path).send({ scope: 'everyone', messageIds: [first.id, third.id] }).expect(200);
    expect(await prisma.message.count({ where: { id: { in: [first.id, second.id, third.id] } } })).toBe(0);
    await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
  });

  it('authorizes permanent direct chat deletion for either member, removes media/receipts/calls and notifies both users', async () => {
    const chat = await create({
      participant: [ids[1]],
      firstMessage: 'Erase this',
    });
    const a = await socket(0);
    const b = await socket(1);
    const message = await prisma.message.findFirstOrThrow({
      where: { chatId: chat.id },
    });
    await prisma.messageReadStatus.create({
      data: { messageId: message.id, userId: ids[1] },
    });
    await prisma.call.create({
      data: {
        chatId: chat.id,
        callerId: ids[0],
        calleeId: ids[1],
        mode: 'audio',
      },
    });
    const upload = await request(base)
      .post(`/api/v1/files/chats/${chat.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .attach(
        'file',
        await sharp({
          create: { width: 8, height: 8, channels: 3, background: '#fff' },
        })
          .png()
          .toBuffer(),
        'picture.png',
      )
      .expect(201);
    const file = await prisma.uploadFile.findUniqueOrThrow({
      where: { id: upload.body.id },
    });
    await http(2).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(404);
    const activeCall = await a.emitWithAck('call:start', {
      chatId: chat.id,
      mode: 'audio',
    });
    expect(activeCall.id).toBeTruthy();
    const removedA = once(a, 'chat:removed');
    const removedB = once(b, 'chat:removed');
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
    expect((await removedA).chatId).toBe(chat.id);
    expect((await removedB).chatId).toBe(chat.id);
    expect(app.get(CallsService).pending(ids[1])).toBeNull();
    expect(await prisma.chat.findUnique({ where: { id: chat.id } })).toBeNull();
    expect(
      await prisma.messageReadStatus.count({
        where: { messageId: message.id },
      }),
    ).toBe(0);
    expect(await prisma.call.count({ where: { chatId: chat.id } })).toBe(0);
    expect(await prisma.uploadFile.count({ where: { chatId: chat.id } })).toBe(
      0,
    );
    await expect(access(join(directory, file.storageKey))).rejects.toThrow();
    await http(0).get(`polling/${chat.id}`).expect(403);
    const recreated = await create({ participant: [ids[1]] });
    expect(recreated.id).not.toBe(chat.id);
    await http(0).delete(`chats/${recreated.id}`).send({ scope: 'everyone' }).expect(200);
  });
  it('allows only the group owner to delete a group, including after ownership transfer', async () => {
    const chat = await create({
      isGroup: true,
      name: 'Delete group',
      participant: [ids[1], ids[2]],
    });
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(403);
    await http(0).post(`groups/${chat.id}/owner/${ids[1]}`).expect(201);
    await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(403);
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
    expect(
      await prisma.chatParticipant.count({ where: { chatId: chat.id } }),
    ).toBe(0);
  });
  it('documents chat pins in OpenAPI', async () => {
    const { body } = await request(base).get('/v1/documentations/openapi.json').expect(200);
    const route = body.paths['/api/v1/realtime/chats/{id}/pin'].patch;
    expect(route.security).toEqual([{ bearer: [] }]);
    expect(route.responses).toMatchObject({ 200: {}, 400: {}, 401: {}, 404: {} });
    expect(body.components.schemas.PinChatDto).toMatchObject({
      required: ['pinned'],
      properties: { pinned: { type: 'boolean' } },
    });
    expect(body.components.schemas.ChatListEntry.properties.pinnedAt)
      .toMatchObject({ type: 'string', format: 'date-time', nullable: true });
  });

  it.each(['direct chat', 'channel'])('keeps %s pins private and synchronizes them across devices', async (kind) => {
    const chat = kind === 'channel'
      ? (await http().post('channels').send({ name: 'Pin test', visibility: 'PRIVATE' }).expect(201)).body.data
      : await create({ participant: [ids[1]], firstMessage: 'Pin test' });
    if (kind === 'channel') {
      chatIds.push(chat.id);
      await http().post(`groups/${chat.id}/members`).send({ participant: [ids[1]] }).expect(201);
    }

    const { accessToken } = await app.get(AuthTokenService).signToken(ids[1]);
    const device = await socket(1, accessToken);
    const pinPath = `chats/${chat.id}/pin`;
    const pinFor = (list: { id: number; pinnedAt: string | null }[]) =>
      list.find(({ id }) => id === chat.id)?.pinnedAt;
    await http(2).patch(pinPath).send({ pinned: true }).expect(404);
    await http(1).patch(pinPath).send({ pinned: 'true' }).expect(400);

    const pinned = once(device, 'chat:inbox-updated');
    await http(1).patch(pinPath).send({ pinned: true }).expect(200);
    expect(await pinned).toEqual({ chatId: chat.id });
    const pinnedAt = pinFor(await device.emitWithAck('chat:list'));
    expect(pinnedAt).toEqual(expect.any(String));

    const newSession = await app.get(AuthTokenService).signToken(ids[1]);
    const newDevice = await socket(1, newSession.accessToken);
    expect(pinFor(await newDevice.emitWithAck('chat:list'))).toBe(pinnedAt);
    newDevice.disconnect();

    await http(1).patch(pinPath).send({ pinned: true }).expect(200);
    expect(pinFor((await http(1).get('polling').expect(200)).body.data)).toBe(pinnedAt);
    expect(pinFor((await http(0).get('polling').expect(200)).body.data)).toBeNull();

    const unpinned = once(device, 'chat:inbox-updated');
    await http(1).patch(pinPath).send({ pinned: false }).expect(200);
    expect(await unpinned).toEqual({ chatId: chat.id });
    expect(pinFor(await device.emitWithAck('chat:list'))).toBeNull();

    await http(1).patch(pinPath).send({ pinned: true }).expect(200);
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'me' }).expect(200);
    await http(1).patch(pinPath).send({ pinned: true }).expect(404);
    const member = await prisma.chatParticipant.findUniqueOrThrow({
      where: { userId_chatId: { userId: ids[1], chatId: chat.id } },
      include: { pin: true },
    });
    expect(member.pin).toBeNull();
    await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
    device.disconnect();
  });

  it('keeps mute private to a member and suppresses in-app notifications while preserving inbox updates', async () => {
    const chat = await create({ participant: [ids[1]] });
    const a = await socket(0);
    const b = await socket(1);
    await b.emitWithAck('notification:presence', {
      active: true,
      chatId: null,
    });
    const notices: any[] = [];
    b.on('notification:new', (value: any) => notices.push(value));
    await http(1)
      .patch(`chats/${chat.id}/mute`)
      .send({ muted: true })
      .expect(200);
    await http(2)
      .patch(`chats/${chat.id}/mute`)
      .send({ muted: true })
      .expect(404);
    expect(
      (await b.emitWithAck('chat:list')).find((c: any) => c.id === chat.id)
        .muted,
    ).toBe(true);
    expect(
      (await a.emitWithAck('chat:list')).find((c: any) => c.id === chat.id)
        .muted,
    ).toBe(false);
    const changed = once(b, 'chat:updated');
    await a.emitWithAck('message:send', {
      chatId: chat.id,
      content: 'Muted message',
    });
    await changed;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(notices).toHaveLength(0);
    await http(1)
      .patch(`chats/${chat.id}/mute`)
      .send({ muted: false })
      .expect(200);
    const notice = once(b, 'notification:new');
    await a.emitWithAck('message:send', {
      chatId: chat.id,
      content: 'Audible message',
    });
    expect((await notice).body).toBe('Audible message');
    await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
  });
  it('validates replies, restricts editing, broadcasts editedAt and clears reply references on hard deletion', async () => {
    const chat = await create({
      participant: [ids[1]],
      firstMessage: 'Original',
    });
    const other = await create({
      participant: [ids[2]],
      firstMessage: 'Private',
    });
    const original = await prisma.message.findFirstOrThrow({
      where: { chatId: chat.id },
    });
    const privateMessage = await prisma.message.findFirstOrThrow({
      where: { chatId: other.id },
    });
    const a = await socket(0);
    const b = await socket(1);
    expect(
      (
        await b.emitWithAck('message:send', {
          chatId: chat.id,
          content: 'Leak?',
          replyToId: privateMessage.id,
        })
      ).id,
    ).toBeUndefined();
    const reply = await b.emitWithAck('message:send', {
      chatId: chat.id,
      content: 'Answer',
      replyToId: original.id,
    });
    expect(reply.replyTo.content).toBe('Original');
    await http(1)
      .patch(`chats/${chat.id}/messages`)
      .send({ messageId: original.id, content: 'Forged' })
      .expect(403);
    const edited = once(b, 'message:updated');
    await http(0)
      .patch(`chats/${chat.id}/messages`)
      .send({ messageId: original.id, content: 'Changed' })
      .expect(200);
    expect((await edited).editedAt).toBeTruthy();
    const history = await http(1).get(`polling/${chat.id}`).expect(200);
    expect(
      history.body.data.chats.find((m: any) => m.id === reply.id).replyTo
        .content,
    ).toBe('Changed');
    const deleted = once(a, 'message:deleted');
    await http(0)
      .delete(`chats/${chat.id}/messages`)
      .send({ scope: 'everyone', messageIds: [original.id] })
      .expect(200);
    expect((await deleted).messageIds).toEqual([original.id]);
    expect(
      (await prisma.message.findUniqueOrThrow({ where: { id: reply.id } }))
        .replyToId,
    ).toBeNull();
    const sync = await http(1)
      .post(`chats/${chat.id}/messages/sync`)
      .send({ messageIds: [original.id, reply.id] })
      .expect(201);
    expect(sync.body.data.map((m: any) => m.id)).toEqual([reply.id]);
    await http(1)
      .delete(`chats/${chat.id}/messages`)
      .send({ scope: 'everyone', messageIds: [reply.id] })
      .expect(200);
    await http(1).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
  });
  it('forwards selected text and media in order with independent files and rejects inaccessible destinations', async () => {
    const source = await create({
      participant: [ids[1]],
      firstMessage: 'First',
    });
    const destination = await create({ participant: [ids[2]] });
    const inaccessible = await http(2)
      .post('polling/create-chat')
      .send({ participant: [ids[3]] })
      .expect(201);
    chatIds.push(inaccessible.body.data.id);
    const a = await socket(0);
    const first = await prisma.message.findFirstOrThrow({
      where: { chatId: source.id },
    });
    const upload = await request(base)
      .post(`/api/v1/files/chats/${source.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .attach(
        'file',
        await sharp({
          create: { width: 8, height: 8, channels: 3, background: '#fff' },
        })
          .png()
          .toBuffer(),
        'picture.png',
      )
      .expect(201);
    const secondUpload = await request(base)
      .post(`/api/v1/files/chats/${source.id}`)
      .auth(tokens[0], { type: 'bearer' })
      .attach(
        'file',
        await sharp({
          create: { width: 16, height: 8, channels: 3, background: '#000' },
        })
          .png()
          .toBuffer(),
        'second.png',
      )
      .expect(201);
    const media = await a.emitWithAck('message:send', {
      chatId: source.id,
      content: 'Second',
      attachmentIds: [upload.body.id, secondUpload.body.id],
    });
    const reply = await a.emitWithAck('message:send', {
      chatId: source.id,
      content: 'About the second photo',
      replyToId: media.id,
      replyToPhotoId: secondUpload.body.id,
    });
    expect(reply).toMatchObject({
      replyToId: media.id,
      replyToPhotoId: secondUpload.body.id,
    });
    await http(0)
      .post('polling')
      .send({
        chatId: source.id,
        content: 'Mismatched photo',
        replyToId: first.id,
        replyToPhotoId: secondUpload.body.id,
      })
      .expect(400);
    const photoForward = await http(0)
      .post(`chats/${source.id}/forward`)
      .send({
        messageIds: [media.id],
        targetChatId: destination.id,
        photoId: secondUpload.body.id,
      })
      .expect(201);
    const [forwardedPhoto] = photoForward.body.data;
    expect(forwardedPhoto.content).toBe('');
    expect(forwardedPhoto.attachments).toHaveLength(1);
    expect(forwardedPhoto.attachments[0]).toMatchObject({ width: 16, height: 8 });
    expect(forwardedPhoto.attachments[0].id).not.toBe(secondUpload.body.id);
    await http(0)
      .post(`chats/${source.id}/forward`)
      .send({ messageIds: [media.id], targetChatId: inaccessible.body.data.id })
      .expect(404);
    const result = await http(0)
      .post(`chats/${source.id}/forward`)
      .send({ messageIds: [media.id, first.id], targetChatId: destination.id })
      .expect(201);
    expect(result.body.data.map((m: any) => m.content)).toEqual([
      'First',
      'Second',
    ]);
    expect(
      result.body.data.every((m: any) => m.forwarded && m.senderId === ids[0]),
    ).toBe(true);
    const copyId = result.body.data[1].attachments[0].id;
    expect(copyId).not.toBe(upload.body.id);
    await http(1).delete(`chats/${source.id}`).send({ scope: 'everyone' }).expect(200);
    await request(base)
      .get(`/api/v1/files/${copyId}/content`)
      .auth(tokens[2], { type: 'bearer' })
      .expect(200);
    await http(0)
      .delete(`chats/${destination.id}/messages`)
      .send({ scope: 'everyone', messageIds: result.body.data.map((m: any) => m.id) })
      .expect(200);
    expect(
      await prisma.uploadFile.findUnique({ where: { id: copyId } }),
    ).toBeNull();
  });
  it('provisions a private saved chat and keeps a forwarded attachment after its author deletes the source', async () => {
    const owner = await socket(0);
    const other = await socket(1);
    const [listed, socketList, otherList] = await Promise.all([
      http(0).get('polling').expect(200),
      owner.emitWithAck('chat:list'),
      http(1).get('polling').expect(200),
    ]);
    const saved = listed.body.data.filter(
      (chat: any) => chat.savedOwnerId === ids[0],
    );
    expect(saved).toHaveLength(1);
    const savedId = saved[0].id;
    expect(
      socketList
        .filter((chat: any) => chat.savedOwnerId === ids[0])
        .map((chat: any) => chat.id),
    ).toEqual([savedId]);
    expect(otherList.body.data.some((chat: any) => chat.id === savedId)).toBe(
      false,
    );
    await http(1).get(`polling/${savedId}`).expect(403);
    expect(
      await other.emitWithAck('chat:join', { chatId: savedId }),
    ).toHaveProperty('message');
    expect(await owner.emitWithAck('chat:join', { chatId: savedId })).toEqual({
      chatId: savedId,
    });
    const note = await owner.emitWithAck('message:send', {
      chatId: savedId,
      content: 'Private note',
    });
    expect(note).toMatchObject({ chatId: savedId, content: 'Private note' });

    const source = await create({ participant: [ids[1]] });
    const upload = await request(base)
      .post(`/api/v1/files/chats/${source.id}`)
      .auth(tokens[1], { type: 'bearer' })
      .attach(
        'file',
        await sharp({
          create: { width: 8, height: 8, channels: 3, background: '#fff' },
        })
          .png()
          .toBuffer(),
        'photo.png',
      )
      .expect(201);
    const original = await other.emitWithAck('message:send', {
      chatId: source.id,
      content: 'Keep this photo',
      attachmentId: upload.body.id,
    });
    await http(1)
      .post(`chats/${source.id}/forward`)
      .send({ messageIds: [original.id], targetChatId: savedId })
      .expect(404);
    const forwarded = await http(0)
      .post(`chats/${source.id}/forward`)
      .send({ messageIds: [original.id], targetChatId: savedId })
      .expect(201);
    const copy = forwarded.body.data[0];
    expect(copy).toMatchObject({
      content: original.content,
      senderId: ids[0],
      forwardedFrom: { id: ids[1] },
      savedFrom: { id: original.id, chatId: source.id },
    });
    expect(copy.attachments[0].id).not.toBe(upload.body.id);
    const originalPath = `polling/${source.id}/window?aroundId=${original.id}`;
    await http(0).get(originalPath).expect(200);
    await http(1)
      .delete(`chats/${source.id}/messages`)
      .send({ scope: 'everyone', messageIds: [original.id] })
      .expect(200);
    await http(0).get(originalPath).expect(404);
    const history = await http(0).get(`polling/${savedId}`).expect(200);
    expect(
      history.body.data.chats.find((message: any) => message.id === copy.id),
    ).toMatchObject({
      content: original.content,
      forwardedFrom: { id: ids[1] },
      savedFrom: null,
      attachments: [{ id: copy.attachments[0].id }],
    });
    const file = `/api/v1/files/${copy.attachments[0].id}/content`;
    await request(base)
      .get(file)
      .auth(tokens[0], { type: 'bearer' })
      .expect(200);
    await request(base)
      .get(file)
      .auth(tokens[1], { type: 'bearer' })
      .expect(403);
    await http(0).delete(`chats/${savedId}`).send({ scope: 'everyone' }).expect(403);
    await http(0)
      .delete(`chats/${savedId}/messages`)
      .send({ scope: 'everyone', messageIds: [copy.id] })
      .expect(200);
    await request(base)
      .get(file)
      .auth(tokens[0], { type: 'bearer' })
      .expect(404);
  });

  it('sends and forwards built-in animations as persistent chat messages', async () => {
    const source = await create({ participant: [ids[1]] });
    const target = await create({ participant: [ids[2]] });
    const author = await socket(0);
    const recipient = await socket(1);
    await recipient.emitWithAck('chat:join', { chatId: source.id });
    for (const [animationId, content] of [['mac-sticker-1', 'Sticker'], ['sample-gif', 'GIF']]) {
      const live = once(recipient, 'message:new');
      const sent = await author.emitWithAck('message:send', {
        chatId: source.id,
        content: '',
        animationId,
      });
      expect(sent).toMatchObject({ animationId, content, attachments: [] });
      expect(await live).toMatchObject({ id: sent.id, animationId });
      const history = await http(1).get(`polling/${source.id}`).expect(200);
      expect(history.body.data.chats).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: sent.id, animationId }),
      ]));
      const forward = await http().post(`chats/${source.id}/forward`)
        .send({ messageIds: [sent.id], targetChatId: target.id }).expect(201);
      expect(forward.body.data[0]).toMatchObject({ animationId, content });
      await http().patch(`chats/${source.id}/messages`)
        .send({ messageId: sent.id, content: 'Changed' }).expect(403);
    }
    expect(await author.emitWithAck('message:send', {
      chatId: source.id,
      content: '',
      animationId: 'unknown',
    })).toMatchObject({ message: 'Unknown chat animation.' });
  });

  it('uploads, privately saves and resends custom animations after the original message is deleted', async () => {
    const source = await create({ participant: [ids[1]] });
    const target = await create({ participant: [ids[2]] });
    const author = await socket(0);
    const recipient = await socket(1);
    const files = join(__dirname, '../../frontend/public');
    const route = 'animations';
    const [sticker, gif] = await Promise.all([
      http().post(`${route}/upload/STICKER`)
        .attach('file', join(files, 'animated-stickers/AnimatedSticker2.tgs')).expect(201),
      http().post(`${route}/upload/GIF`)
        .attach('file', join(files, 'chat-animations/sample-gif.mp4')).expect(201),
    ]);
    expect(sticker.body.kind).toBe('STICKER');
    expect(gif.body.kind).toBe('GIF');
    for (const asset of [sticker.body, gif.body]) {
      const { id } = asset;
      const payload = { chatId: source.id, content: '', animationId: id };
      await http(1).get(`${route}/${id}/content`).expect(404);
      expect(await recipient.emitWithAck('message:send', payload))
        .toMatchObject({ message: 'Unknown chat animation.' });
      const message = await author.emitWithAck('message:send', payload);
      expect(message).toMatchObject({ customAnimationId: id, animationId: null });
      await http(1).get(`${route}/${id}/content`).expect(200);
      await http(2).get(`${route}/${id}/content`).expect(404);
      await http(2).put(`${route}/messages/${message.id}`).expect(404);
      for (let attempt = 0; attempt < 2; attempt++)
        expect((await http(1).put(`${route}/messages/${message.id}`).expect(200)).body).toEqual(asset);
      expect((await http(1).get(route).expect(200)).body).toEqual([asset]);
      expect((await http(2).get(route).expect(200)).body).toEqual([]);

      const forwarded = await http().post(`chats/${source.id}/forward`)
        .send({ messageIds: [message.id], targetChatId: target.id }).expect(201);
      expect(forwarded.body.data[0].customAnimationId).toBe(id);
      await http().delete(`chats/${source.id}/messages`)
        .send({ messageIds: [message.id], scope: 'everyone' }).expect(200);
      await http(1).get(`${route}/${id}/content`).expect(200);
      const resent = await recipient.emitWithAck('message:send', payload);
      expect(resent.customAnimationId).toBe(id);
      await http(1).delete(`${route}/${id}`).expect(204);
      expect(await recipient.emitWithAck('message:send', payload))
        .toMatchObject({ message: 'Unknown chat animation.' });
    }
    expect((await http(0).get(route).expect(200)).body).toEqual([]);
    expect((await http(1).get(route).expect(200)).body).toEqual([]);
  });

  it('keeps the original author through chained forwards, source deletion and history reloads', async () => {
    const source = await create({ participant: [ids[1]] });
    const target = await create({ participant: [ids[2]] });
    const peer = await socket(1);
    const original = await peer.emitWithAck('message:send', {
      chatId: source.id,
      content: 'Original author',
    });
    const first = await http(0)
      .post(`chats/${source.id}/forward`)
      .send({ messageIds: [original.id], targetChatId: target.id })
      .expect(201);
    expect(first.body.data[0].forwardedFrom.id).toBe(ids[1]);
    expect(first.body.data[0].senderId).toBe(ids[0]);
    const third = await http(2)
      .post('polling/create-chat')
      .send({ participant: [ids[3]] })
      .expect(201);
    chatIds.push(third.body.data.id);
    const second = await http(2)
      .post(`chats/${target.id}/forward`)
      .send({
        messageIds: [first.body.data[0].id],
        targetChatId: third.body.data.id,
      })
      .expect(201);
    expect(second.body.data[0].forwardedFrom.id).toBe(ids[1]);
    expect(second.body.data[0].senderId).toBe(ids[2]);
    await http(1).delete(`chats/${source.id}`).send({ scope: 'everyone' }).expect(200);
    const history = await http(3)
      .get(`polling/${third.body.data.id}`)
      .expect(200);
    expect(
      history.body.data.chats.find((m: any) => m.id === second.body.data[0].id)
        .forwardedFrom.id,
    ).toBe(ids[1]);
    const profile = await http(3).get(`user/${ids[1]}`).expect(200);
    expect(profile.body.data.profile.firstname).toBe('Member 1');
    expect(profile.body.data.password).toBeUndefined();
    expect(profile.body.data.lastSeenAt).toBeUndefined();
  });
  it('counts and paginates shared content across history, excludes draft/avatar files and enforces membership', async () => {
    const chat = await create({
      isGroup: true,
      name: 'Shared content',
      participant: [ids[1]],
    });
    await prisma.message.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        chatId: chat.id,
        senderId: ids[0],
        content: `https://example.invalid/${i}`,
      })),
    });
    const photo = await prisma.message.create({
      data: { chatId: chat.id, senderId: ids[0], content: 'Photo' },
    });
    const metadata = {
      ownerId: ids[0],
      chatId: chat.id,
      kind: 'IMAGE',
      mimeType: 'image/webp',
      width: 8,
      height: 8,
      size: 10,
    };
    await prisma.uploadFile.create({
      data: {
        ...metadata,
        storageKey: `media/shared-${chat.id}`,
        messageId: photo.id,
      },
    });
    await prisma.uploadFile.create({
      data: { ...metadata, storageKey: `media/draft-${chat.id}` },
    });
    const avatar = await prisma.uploadFile.create({
      data: { ...metadata, storageKey: `media/avatar-${chat.id}` },
    });
    await prisma.chat.update({
      where: { id: chat.id },
      data: { avatarId: avatar.id },
    });
    await request(base)
      .get(`/api/v1/realtime/polling/${chat.id}/shared`)
      .expect(401);
    await http(2).get(`polling/${chat.id}/shared`).expect(403);
    await http(1).get(`polling/${chat.id}/shared?kind=GIF`).expect(400);
    const counts = await http(1).get(`polling/${chat.id}/shared`).expect(200);
    expect(counts.body.data.counts).toEqual({
      IMAGE: 1,
      VIDEO: 0,
      AUDIO: 0,
      MUSIC: 0,
      LINK: 25,
    });
    const images = await http(1)
      .get(`polling/${chat.id}/shared?kind=IMAGE`)
      .expect(200);
    expect(images.body.data.messages.map((m: any) => m.id)).toEqual([photo.id]);
    const first = await http(1)
      .get(`polling/${chat.id}/shared?kind=LINK`)
      .expect(200);
    expect(first.body.data.messages).toHaveLength(20);
    const second = await http(1)
      .get(
        `polling/${chat.id}/shared?kind=LINK&beforeId=${first.body.data.nextCursor}`,
      )
      .expect(200);
    expect(second.body.data.messages).toHaveLength(5);
    expect(second.body.data.nextCursor).toBeNull();
    await http(0)
      .delete(`chats/${chat.id}/messages`)
      .send({ scope: 'everyone', messageIds: [photo.id] })
      .expect(200);
    expect(
      (await http(1).get(`polling/${chat.id}/shared`).expect(200)).body.data
        .counts.IMAGE,
    ).toBe(0);
    await http(0).delete(`groups/${chat.id}/members/${ids[1]}`).expect(200);
    await http(1).get(`polling/${chat.id}/shared?kind=LINK`).expect(403);
    await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
  });
  it.each([false, true])(
    'shares pins between members and removes deleted pins (group: %s)',
    async (isGroup) => {
      const chat = await create({
        participant: [ids[3]],
        firstMessage: 'First pinned message',
        ...(isGroup ? { isGroup, name: 'Pinned messages' } : {}),
      });
      const first = await prisma.message.findFirstOrThrow({
        where: { chatId: chat.id, content: 'First pinned message' },
      });
      const second = await prisma.message.create({
        data: { chatId: chat.id, senderId: ids[0], content: 'Second pin' },
      });
      const pins = `chats/${chat.id}/pins`;
      const pin = (messageId: number) =>
        `chats/${chat.id}/messages/${messageId}/pin`;
      const put = (index: number, path: string) =>
        request(base)
          .put(`/api/v1/realtime/${path}`)
          .auth(tokens[index], { type: 'bearer' });
      await http(2).get(pins).expect(404);
      await put(2, pin(first.id)).expect(404);

      const peer = await socket(0);
      const changed = once(peer, 'message:pins');
      await put(3, pin(first.id)).expect(200);
      expect(await changed).toEqual({ chatId: chat.id });
      await put(3, pin(second.id)).expect(200);
      await put(3, pin(first.id)).expect(200);
      const listed = await http().get(pins).expect(200);
      expect(listed.body.data.map((message) => message.id)).toEqual([
        second.id,
        first.id,
      ]);

      await http(3).delete(pin(first.id)).expect(200);
      await http(0)
        .delete(`chats/${chat.id}/messages`)
        .send({ scope: 'everyone', messageIds: [second.id] })
        .expect(200);
      const empty = await http(3).get(pins).expect(200);
      expect(empty.body.data).toEqual([]);
      peer.disconnect();
      await http(0).delete(`chats/${chat.id}`).send({ scope: 'everyone' }).expect(200);
    },
  );

  it('delivers mentions through mute and keeps personal mention activity until dismissed', async () => {
    const chat = await create({ isGroup: true, name: 'Muted mentions', participant: [ids[1], ids[2]] });
    const author = await socket(0);
    const recipient = await socket(1);
    const otherMember = await socket(2);
    for (const index of [1, 2])
      await http(index).patch(`chats/${chat.id}/mute`).send({ muted: true }).expect(200);
    await recipient.emitWithAck('notification:presence', { active: true, chatId: null });

    const token = '@' + usernames[1].toUpperCase();
    const outsider = '@' + usernames[3];
    const notice = once(recipient, 'notification:new');
    const message = await author.emitWithAck('message:send', {
      chatId: chat.id,
      content: `Hi ${token}, ${token}! email${outsider}.invalid ${outsider}`,
    });
    expect(message.mentions).toEqual([{ userId: ids[1], token }]);
    await expect(notice).resolves.toMatchObject({
      messageId: String(message.id),
      recipientId: String(ids[1]),
      body: expect.stringContaining('mentioned you'),
    });
    const loadChat = async (client: any) =>
      (await client.emitWithAck('chat:list')).find((entry: { id: number }) => entry.id === chat.id);
    expect((await loadChat(recipient)).attention.mentions).toEqual({ count: 1, messageId: message.id });
    expect((await loadChat(otherMember)).attention.mentions).toBeUndefined();

    await recipient.emitWithAck('message:read', { chatId: chat.id, messageIds: [message.id] });
    expect((await loadChat(recipient)).attention.mentions.count).toBe(1);

    const acknowledge = (index: number) => request(base)
      .put(`/api/v1/realtime/chats/${chat.id}/messages/${message.id}/mentions/read`)
      .auth(tokens[index], { type: 'bearer' });
    await acknowledge(3).expect(404);
    await acknowledge(2).expect(200);
    expect((await loadChat(recipient)).attention.mentions.count).toBe(1);

    const changed = once(recipient, 'chat:inbox-updated');
    await acknowledge(1).expect(200);
    await expect(changed).resolves.toEqual({ chatId: chat.id });
    await acknowledge(1).expect(200);
    expect((await loadChat(recipient)).attention.mentions).toBeUndefined();

    const edited = await http(0).patch(`chats/${chat.id}/messages`)
      .send({ messageId: message.id, content: `Edited ${token}` }).expect(200);
    expect(edited.body.data.mentions).toEqual([{ userId: ids[1], token }]);
    expect((await loadChat(recipient)).attention.mentions).toBeUndefined();
    const removed = await http(0).patch(`chats/${chat.id}/messages`)
      .send({ messageId: message.id, content: 'Mention removed' }).expect(200);
    expect(removed.body.data.mentions).toEqual([]);
  });

  it('shows unread group activity only to the author and preserves newer reactions on acknowledgement', async () => {
    const chat = await create({
      isGroup: true,
      name: 'Unread group activity',
      participant: [ids[1], ids[2]],
      firstMessage: 'Original message',
    });
    const author = await socket(0);
    const original = await prisma.message.findFirstOrThrow({
      where: { chatId: chat.id, content: 'Original message' },
    });
    const reply = await http(1)
      .post('polling')
      .send({ chatId: chat.id, content: 'Reply to the author', replyToId: original.id })
      .expect(201);
    const path = `/api/v1/realtime/chats/${chat.id}/messages/${original.id}`;
    const react = (index: number, emoji: string | null) =>
      request(base).put(`${path}/reaction`).auth(tokens[index], { type: 'bearer' }).send({ emoji });
    const read = (index: number, reactionVersion: number) =>
      request(base).put(`${path}/reactions/read`).auth(tokens[index], { type: 'bearer' }).send({ reactionVersion });
    const inbox = async (index: number) => {
      const response = await http(index).get('polling').expect(200);
      return response.body.data.find((entry: { id: number }) => entry.id === chat.id);
    };

    await react(0, '👍').expect(200);
    expect((await inbox(0)).attention).toEqual({
      replies: { count: 1, messageId: reply.body.data.id },
    });
    const invalidation = once(author, 'chat:inbox-updated');
    const firstReaction = await react(1, '👍').expect(200);
    await expect(invalidation).resolves.toEqual({ chatId: chat.id });
    const version = firstReaction.body.data.reactionVersion;
    const list = await author.emitWithAck('chat:list');
    expect(list.find((entry: { id: number }) => entry.id === chat.id).attention).toEqual({
      replies: { count: 1, messageId: reply.body.data.id },
      reactions: { count: 1, messageId: original.id, reactionVersion: version },
    });
    expect(await inbox(2)).toMatchObject({ attention: {}, _count: { messages: 2 } });
    await read(2, version).expect(404);

    const newer = await react(2, '🔥').expect(200);
    await read(0, version).expect(200);
    expect((await inbox(0)).attention.reactions).toEqual({
      count: 1,
      messageId: original.id,
      reactionVersion: newer.body.data.reactionVersion,
    });
    await read(0, newer.body.data.reactionVersion).expect(200);
    await react(1, '👍').expect(200);
    expect((await inbox(0)).attention).toEqual({
      replies: { count: 1, messageId: reply.body.data.id },
    });
    await author.emitWithAck('message:read', {
      chatId: chat.id,
      messageIds: [reply.body.data.id],
    });
    expect((await inbox(0)).attention).toEqual({});
    await react(1, '🔥').expect(200);
    expect((await inbox(0)).attention.reactions.count).toBe(1);
    await react(1, null).expect(200);
    expect((await inbox(0)).attention).toEqual({});
  });

  it('counts direct replies as regular unread messages and shows reactions only to the author', async () => {
    const chat = await create({
      participant: [ids[1]],
      firstMessage: 'Original direct message',
    });
    const author = await socket(0);
    const message = await prisma.message.findFirstOrThrow({
      where: { chatId: chat.id, content: 'Original direct message' },
    });
    await http(1)
      .post('polling')
      .send({ chatId: chat.id, content: 'Direct reply', replyToId: message.id })
      .expect(201);
    const path = `/api/v1/realtime/chats/${chat.id}/messages/${message.id}`;
    const notifyAuthor = once(author, 'chat:inbox-updated');
    const reaction = await request(base)
      .put(`${path}/reaction`)
      .auth(tokens[1], { type: 'bearer' })
      .send({ emoji: '👍' })
      .expect(200);
    await expect(notifyAuthor).resolves.toEqual({ chatId: chat.id });
    const reactionVersion = reaction.body.data.reactionVersion;
    const findChat = (list: { id: number }[]) =>
      list.find((entry) => entry.id === chat.id);

    expect(findChat(await author.emitWithAck('chat:list'))).toMatchObject({
      _count: { messages: 1 },
    });
    expect(findChat(await author.emitWithAck('chat:list'))).toHaveProperty(
      'attention',
      { reactions: { count: 1, messageId: message.id, reactionVersion } },
    );
    const peerList = await http(1).get('polling').expect(200);
    expect(findChat(peerList.body.data)).toHaveProperty('attention', {});

    await request(base)
      .put(`${path}/reactions/read`)
      .auth(tokens[0], { type: 'bearer' })
      .send({ reactionVersion })
      .expect(200);
    expect(findChat(await author.emitWithAck('chat:list'))).toMatchObject({
      attention: {},
      _count: { messages: 1 },
    });
  });

  it('persists one reaction per participant, broadcasts changes, and removes reactions with the message', async () => {
    const chat = await create({
      isGroup: true,
      name: 'Reactions',
      participant: [ids[1]],
      firstMessage: 'React here',
    });
    const message = await prisma.message.findFirstOrThrow({
      where: { chatId: chat.id },
    });
    const path = `/api/v1/realtime/chats/${chat.id}/messages/${message.id}/reaction`;
    const react = (index: number, emoji: string | null) =>
      request(base)
        .put(path)
        .auth(tokens[index], { type: 'bearer' })
        .send({ emoji });
    await request(base).put(path).send({ emoji: '👍' }).expect(401);
    await react(2, '👍').expect(404);
    await react(1, 'not an emoji').expect(400);
    await react(1, '👍🔥').expect(400);

    const peer = await socket(0);
    const changed = once(peer, 'message:reactions');
    const first = await react(1, '👍').expect(200);
    expect(await changed).toEqual(first.body.data);
    await react(0, '👍').expect(200);
    await react(1, '❤️‍🔥').expect(200);
    const history = await http(0).get(`polling/${chat.id}`).expect(200);
    const [saved] = history.body.data.chats;
    const reactor = (index: number, emoji: string) => ({
      userId: ids[index],
      emoji,
      user: {
        id: ids[index],
        username: usernames[index],
        deletedAt: null,
        profile: { firstname: `Member ${index}`, lastname: null, avatarId: null },
      },
    });
    expect(saved.reactions).toEqual([
      reactor(0, '👍'),
      reactor(1, '❤️‍🔥'),
    ]);
    const removed = await react(1, null).expect(200);
    expect(removed.body.data.reactionVersion).toBeGreaterThan(
      saved.reactionVersion,
    );
    expect(removed.body.data.reactions).toEqual([reactor(0, '👍')]);
    await http(0)
      .delete(`chats/${chat.id}/messages`)
      .send({ scope: 'everyone', messageIds: [message.id] })
      .expect(200);
    expect(
      await prisma.messageReaction.count({ where: { messageId: message.id } }),
    ).toBe(0);
  });
});
