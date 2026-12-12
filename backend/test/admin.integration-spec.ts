import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon from 'argon2';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { ChatService } from '../src/gateway/chat/chat.service';
import { setupApiDocumentation } from '../src/documentation/setup';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { AuthTokenService } from '../src/modules/auth/token.service';
import type sharpType from 'sharp';
const sharp: typeof sharpType = require('sharp');

describe('admin phase one over HTTP and PostgreSQL', () => {
  let app: INestApplication;
  let directory: string;
  const password = 'admin-integration-only-passphrase';
  const prefix = '/api/v1/admin/';

  beforeAll(async () => {
    const database = process.env.POSTGRES_DATABASE_URL;
    if (
      !database ||
      !new URL(database).pathname.startsWith('/batgram_admin_test_')
    )
      throw new Error('Use a fresh disposable batgram_admin_test_* database.');
    directory = await mkdtemp(join(tmpdir(), 'batgram-admin-integration-'));
    process.env.UPLOAD_DIR = directory;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    setupApiDocumentation(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (directory) await rm(directory, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
  });

  it('isolates staff and chat credentials and enforces account, subscription and quota controls', async () => {
    const db = app.get(PrismaService);
    await db.adminStaff.create({
      data: {
        email: 'root@example.invalid',
        name: 'Super Admin',
        isSuperAdmin: true,
        passwordHash: await argon.hash(password),
      },
    });
    const http = request(app.getHttpServer());
    const signIn = (email: string) =>
      http.post(prefix + 'sessions').send({ email, password });
    const root = (await signIn('root@example.invalid').expect(200)).body
      .token as string;
    const staff = (
      await http
        .get(prefix + 'staff')
        .auth(root, { type: 'bearer' })
        .expect(200)
    ).body;
    const roleId = staff.roles.find(({ name }) => name === 'Support')
      .id as number;
    const supporter = await http
      .post(prefix + 'staff')
      .auth(root, { type: 'bearer' })
      .send({
        name: 'Support staff',
        email: 'support@example.invalid',
        password,
        roleId,
      })
      .expect(201);
    const support = (await signIn('support@example.invalid').expect(200)).body
      .token as string;
    expect(
      (
        await http
          .get(prefix + 'me')
          .auth(support, { type: 'bearer' })
          .expect(200)
      ).body.permissions,
    ).toEqual(['tickets.read', 'tickets.write']);
    for (const route of [
      'dashboard',
      'system',
      'logs',
      'users',
      'staff',
      'plans',
      'audit',
      'otp',
    ])
      await http
        .get(prefix + route)
        .auth(support, { type: 'bearer' })
        .expect(403);
    await http
      .get(prefix + 'dashboard')
      .auth(root, { type: 'bearer' })
      .expect(200);
    await http
      .get(prefix + 'system')
      .auth(root, { type: 'bearer' })
      .expect(200);
    await http
      .get(prefix + 'logs?search=not_found')
      .auth(root, { type: 'bearer' })
      .expect(200);

    const createUser = (index: number) =>
      http
        .post(prefix + 'users')
        .auth(root, { type: 'bearer' })
        .send({
          email: `test${index}@example.invalid`,
          password,
          firstname: 'Phase',
          lastname: 'One',
          username: `phase${index}`,
          phoneNumber: `+98900000000${index}`,
        })
        .expect(201);
    const [alice, bob, cara] = (
      await Promise.all([createUser(1), createUser(2), createUser(3)])
    ).map(({ body }) => body.id as number);
    const token = (await app.get(AuthTokenService).signToken(alice))
      .accessToken;
    await http
      .get(prefix + 'me')
      .auth(token, { type: 'bearer' })
      .expect(401);
    await http
      .get('/api/v1/auth/user-info')
      .auth(root, { type: 'bearer' })
      .expect(401);
    const ticket = await http
      .post('/api/v1/support/tickets')
      .auth(token, { type: 'bearer' })
      .send({
        subject: 'Help request',
        description: 'Submitted by the account owner',
      })
      .expect(201);
    const queue = await http
      .get(prefix + 'tickets')
      .auth(support, { type: 'bearer' })
      .expect(200);
    expect(queue.body.data[0]).toMatchObject({
      id: ticket.body.id,
      userId: alice,
    });
    await http
      .patch(prefix + 'tickets/' + ticket.body.id)
      .auth(support, { type: 'bearer' })
      .send({ resolved: true })
      .expect(204);

    const supportPath = '/api/v1/support/tickets';
    const stranger = (await app.get(AuthTokenService).signToken(bob)).accessToken;
    await http.get(supportPath + '/' + ticket.body.id).auth(token, { type: 'bearer' }).expect(200)
      .expect(({ body }) => expect(body.messages[0].description).toBe('Submitted by the account owner'));
    await http.post(supportPath).auth(token, { type: 'bearer' })
      .send({ topic: 'BUG', description: ' ' }).expect(400);
    const photo = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#acf' } })
      .png().toBuffer();
    const submitted = await http.post(supportPath).auth(token, { type: 'bearer' })
      .field('topic', 'BUG').field('description', 'An issue with the inbox')
      .attach('file', photo, 'inbox.png').expect(201);
    const id = submitted.body.id as number;
    const appTicket = supportPath + '/' + id;
    const staffTicket = prefix + 'tickets/' + id;
    const ticketThread = await http.get(staffTicket).auth(support, { type: 'bearer' }).expect(200);
    expect(ticketThread.body).toMatchObject({ topic: 'BUG', subject: 'Bug report', status: 'open' });
    expect(ticketThread.body.messages[0]).toMatchObject({ description: 'An issue with the inbox', image: { width: 8, height: 6 } });
    const image = '/messages/' + ticketThread.body.messages[0].id + '/image';
    const encoded = await http.get(appTicket + image).auth(token, { type: 'bearer' })
      .expect('Content-Type', /image\/webp/).expect(200);
    expect((await sharp(encoded.body).metadata()).format).toBe('webp');
    await http.get(staffTicket + image).auth(support, { type: 'bearer' }).expect(200);
    await http.get(appTicket + image).auth(stranger, { type: 'bearer' }).expect(404);
    await http.get(appTicket).auth(stranger, { type: 'bearer' }).expect(404);
    await http.get(supportPath).auth(stranger, { type: 'bearer' }).expect(200)
      .expect(({ body }) => expect(body.total).toBe(0));
    await http.post(appTicket + '/messages').auth(stranger, { type: 'bearer' })
      .send({ description: 'Not my ticket' }).expect(404);
    await http.post(appTicket + '/messages').auth(token, { type: 'bearer' })
      .send({ description: 'I can reproduce it', topic: 'USER_REPORT' }).expect(400);
    await http.post(appTicket + '/messages').auth(token, { type: 'bearer' })
      .attach('file', photo, 'follow-up.png').expect(201);
    await http.patch(staffTicket).auth(support, { type: 'bearer' }).send({ status: 'review' }).expect(204);
    await http.post(staffTicket + '/messages').auth(support, { type: 'bearer' })
      .send({ description: 'Thanks, we are investigating.' }).expect(201);
    await http.get(appTicket).auth(token, { type: 'bearer' }).expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ status: 'review', topic: 'BUG' });
        expect(body.messages).toHaveLength(3);
        expect(body.messages[2]).toMatchObject({ fromStaff: true, description: 'Thanks, we are investigating.' });
      });
    await http.patch(staffTicket).auth(support, { type: 'bearer' })
      .send({ status: 'closed' }).expect(204);
    await http.post(appTicket + '/messages').auth(token, { type: 'bearer' })
      .send({ description: 'Closed ticket follow-up' }).expect(409);
    await http.patch(staffTicket).auth(support, { type: 'bearer' })
      .send({ status: 'open' }).expect(204);
    await http.get(supportPath + '?status=open').auth(token, { type: 'bearer' }).expect(200)
      .expect(({ body }) => expect(body.data.map((item) => item.id)).toEqual([id]));

    const plan = (
      await http
        .post(prefix + 'plans')
        .auth(root, { type: 'bearer' })
        .send({
          name: 'Test plan',
          months: 3,
          enabled: true,
          storageBytes: 6,
          contactLimit: 1,
        })
        .expect(201)
    ).body.id;
    const subscriptionRoute = prefix + 'users/' + alice + '/subscriptions';
    await http
      .post(subscriptionRoute)
      .auth(root, { type: 'bearer' })
      .send({ action: 'assign', planId: plan })
      .expect(200);
    const filtered = await http
      .get(prefix + 'users')
      .auth(root, { type: 'bearer' })
      .query({
        search: 'Phase One',
        status: 'active',
        planId: plan,
        sort: 'firstname',
      })
      .expect(200);
    expect(filtered.body.data.map(({ id }) => id)).toEqual([alice]);
    await http
      .get(prefix + 'users/filters')
      .auth(root, { type: 'bearer' })
      .expect(200);

    const startChat = (peer: number) =>
      http
        .post('/api/v1/realtime/polling/create-chat')
        .auth(token, { type: 'bearer' })
        .send({ participant: [peer] });
    const chat = (await startChat(bob).expect(201)).body.data.id;
    expect((await startChat(bob).expect(201)).body.data.id).toBe(chat);
    await startChat(cara).expect(403);

    const animations = '/api/v1/realtime/animations';
    const catalog = animations + '/catalog';
    const adminAnimations = prefix + 'animations';
    const publish = (credential: string, file: Buffer) =>
      http.post(adminAnimations + '/upload/sticker').auth(credential, { type: 'bearer' })
        .attach('file', file, 'celebration.webp');
    const sticker = await sharp(photo).webp().toBuffer();
    await publish(support, sticker).expect(403);
    await publish(token, sticker).expect(401);
    await publish(root, Buffer.from('invalid')).expect(400);
    const { body: published } = await publish(root, sticker).expect(201);
    const descriptor = { id: published.id, kind: 'STICKER' };
    expect(published).toMatchObject({ ...descriptor, catalogName: 'celebration.webp' });
    await http.get(adminAnimations).auth(root, { type: 'bearer' }).expect(200, [published]);
    const preview = adminAnimations + '/' + published.id + '/preview';
    await http.get(preview).auth(support, { type: 'bearer' }).expect(403);
    await http.get(preview).auth(token, { type: 'bearer' }).expect(401);
    const still = await http.get(preview).auth(root, { type: 'bearer' }).expect(200)
      .expect('Content-Type', /image\/png/);
    expect(await sharp(still.body).metadata()).toMatchObject({ format: 'png', width: 8, height: 6 });
    await http.get(catalog).expect(401);
    const content = animations + '/' + published.id + '/content';
    for (const credential of [token, stranger]) {
      await http.get(catalog).auth(credential, { type: 'bearer' }).expect(200, [descriptor]);
      await http.get(content).auth(credential, { type: 'bearer' }).expect('Content-Type', /image\/webp/).expect(200);
      await http.get(animations).auth(credential, { type: 'bearer' }).expect(200, []);
    }
    const { body: personal } = await http.post(animations + '/upload/STICKER')
      .auth(token, { type: 'bearer' }).attach('file', sticker, 'personal.webp').expect(201);
    await http.get(catalog).auth(stranger, { type: 'bearer' }).expect(200, [descriptor]);
    await http.get(animations + '/' + personal.id + '/content').auth(stranger, { type: 'bearer' }).expect(404);

    const chatService = app.get(ChatService);
    const sendSticker = () => chatService.createMessage(chat, bob, '', undefined, undefined, undefined, published.id);
    const sentSticker = await sendSticker();
    expect(sentSticker).toMatchObject({ customAnimationId: published.id, content: 'Sticker' });

    const hide = (id: string) => http.delete(catalog + '/' + id).auth(token, { type: 'bearer' });
    const saveSticker = () => http.put(animations + '/messages/' + sentSticker.id).auth(token, { type: 'bearer' });
    await hide('mac-sticker-1').expect(400);
    await hide('sample-gif').expect(400);
    await hide(personal.id).expect(404);
    await saveSticker().expect(200, descriptor);
    await hide(published.id).expect(204);
    await hide(published.id).expect(204);
    const freshToken = (await app.get(AuthTokenService).signToken(alice)).accessToken;
    await http.get(catalog).auth(freshToken, { type: 'bearer' }).expect(200, []);
    await http.get(animations).auth(freshToken, { type: 'bearer' }).expect(200, []);
    await http.get(catalog).auth(stranger, { type: 'bearer' }).expect(200, [descriptor]);
    await http.get(adminAnimations).auth(root, { type: 'bearer' }).expect(200, [published]);
    await http.get(content).auth(freshToken, { type: 'bearer' }).expect(200);
    await saveSticker().expect(200, descriptor);
    await http.get(catalog).auth(token, { type: 'bearer' }).expect(200, [descriptor]);

    await http.delete(adminAnimations + '/' + published.id).auth(root, { type: 'bearer' }).expect(204);
    await http.get(preview).auth(root, { type: 'bearer' }).expect(404);
    await http.get(catalog).auth(stranger, { type: 'bearer' }).expect(200, []);
    await expect(sendSticker()).rejects.toThrow('Unknown chat animation.');
    await http.get(content).auth(token, { type: 'bearer' }).expect(200);
    const outsider = (await app.get(AuthTokenService).signToken(cara)).accessToken;
    await http.get(content).auth(outsider, { type: 'bearer' }).expect(404);

    const privateMessage = await db.message.create({
      data: { chatId: chat, senderId: alice, content: 'private-test-marker' },
    });
    const upload = (name: string) =>
      http
        .post('/api/v1/files/chats/' + chat + '/document')
        .auth(token, { type: 'bearer' })
        .attach('file', Buffer.from('abcd'), name);
    const uploads = await Promise.all([
      upload('first.txt'),
      upload('second.txt'),
    ]);
    expect(uploads.map(({ status }) => status).sort()).toEqual([201, 413]);
    await db.uploadFile.update({
      where: { id: uploads.find(({ status }) => status === 201)!.body.id },
      data: { messageId: privateMessage.id },
    });
    await http
      .post('/api/v1/realtime/chats/' + chat + '/forward')
      .auth(token, { type: 'bearer' })
      .send({ messageIds: [privateMessage.id], targetChatId: chat })
      .expect(413);
    const detailRoute = prefix + 'users/' + alice;
    const detail = await http
      .get(detailRoute)
      .auth(root, { type: 'bearer' })
      .expect(200);
    expect(detail.body.usage).toMatchObject({
      fileCount: 1,
      usedBytes: '4',
      remainingBytes: '2',
      contacts: 1,
    });
    const usage = await http.get('/api/v1/files/usage').auth(token, { type: 'bearer' }).expect(200);
    expect(usage.body).toMatchObject({
      storageBytes: '6', usedBytes: '4', remainingBytes: '2',
      categories: [{ kind: 'DOCUMENT', bytes: '4', count: 1 }],
    });
    const plans = await http.get('/api/v1/files/storage-plans').auth(token, { type: 'bearer' }).expect(200);
    expect(plans.body).toContainEqual(expect.objectContaining({ months: 3, storageBytes: '6' }));
    expect(JSON.stringify(detail.body)).not.toMatch(
      /private-test-marker|first\.txt|second\.txt|storageKey|password/,
    );
    await http
      .put(detailRoute + '/storage')
      .auth(root, { type: 'bearer' })
      .send({ storageBytes: 20 })
      .expect(204);
    await upload('within-override.txt').expect(201);

    await http
      .post(subscriptionRoute)
      .auth(root, { type: 'bearer' })
      .send({ action: 'renew' })
      .expect(200);
    await http
      .post(subscriptionRoute)
      .auth(root, { type: 'bearer' })
      .send({ action: 'cancel' })
      .expect(200);
    const history = await http
      .get(subscriptionRoute)
      .auth(root, { type: 'bearer' })
      .expect(200);
    expect(history.body.map(({ status }) => status)).toEqual([
      'cancelled',
      'replaced',
    ]);
    await http
      .patch(detailRoute)
      .auth(root, { type: 'bearer' })
      .send({ status: 'disabled' })
      .expect(204);
    await http
      .get('/api/v1/auth/user-info')
      .auth(token, { type: 'bearer' })
      .expect(401);
    await http
      .patch(detailRoute)
      .auth(root, { type: 'bearer' })
      .send({ status: 'active' })
      .expect(204);
    await http
      .get('/api/v1/auth/user-info')
      .auth(token, { type: 'bearer' })
      .expect(401);
    await http.delete(detailRoute).auth(root, { type: 'bearer' }).expect(204);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: alice } })).email,
    ).toBeNull();
    expect(await db.message.count({ where: { chatId: chat } })).toBe(2);

    await http
      .patch(prefix + 'staff/' + supporter.body.id)
      .auth(root, { type: 'bearer' })
      .send({ disabled: true })
      .expect(204);
    await http
      .get(prefix + 'tickets')
      .auth(support, { type: 'bearer' })
      .expect(401);
    await http
      .get(prefix + 'audit')
      .auth(root, { type: 'bearer' })
      .expect(200);
    const openapi = await http
      .get('/v1/documentations/openapi.json')
      .expect(200);
    expect(openapi.body.paths[prefix + 'users'].get.security).toContainEqual({
      staff: [],
    });
    const ticketRoutes = openapi.body.paths['/api/v1/support/tickets'];
    const hideRoute = openapi.body.paths[catalog + '/{id}'].delete;
    expect(hideRoute.security).toContainEqual({ bearer: [] });
    expect(hideRoute.responses['204'].content).toBeUndefined();
    expect(ticketRoutes.post.security).toContainEqual({ bearer: [] });
    expect(ticketRoutes.post.requestBody.content['multipart/form-data']).toBeDefined();
    expect(openapi.body.paths[prefix + 'tickets/{id}/messages/{messageId}/image'].get.security)
      .toContainEqual({ staff: [] });
    expect(
      openapi.body.paths['/api/v1/realtime/polling/create-chat'].post.responses[
        '403'
      ],
    ).toBeDefined();
  });
});
