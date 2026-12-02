import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { corsOrigin } from '../src/config/browser-origin';
import { setupApiDocumentation } from '../src/documentation/setup';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { accessJwt, AuthTokenService } from '../src/modules/auth/token.service';

const { io } = require('../../frontend/node_modules/socket.io-client');
const headers = { 'X-Batgram-Session': '1' };
const authPath = '/api/v1/auth/';
const password = 'a-long-test-password';
const suffix = randomUUID() + '@example.invalid';
const email = 'session-' + suffix;
const cookieName =
  process.env.NODE_ENV === 'production'
    ? '__Secure-batgram-refresh'
    : 'batgram-refresh';

function refreshCookie(response: { headers: Record<string, unknown> }) {
  const values = response.headers['set-cookie'] as string[];
  const cookie = values.find((value) => value.startsWith(cookieName + '='));
  expect(cookie).toBeDefined();
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  expect(cookie).toContain('Path=/api/v1/auth');
  if (process.env.NODE_ENV === 'production') expect(cookie).toContain('Secure');
  return cookie!.split(';')[0];
}

describe('browser session security over PostgreSQL, HTTP and Socket.IO', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.enableCors({ origin: corsOrigin, credentials: true });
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
    await request(base)
      .post(authPath + 'signup')
      .set(headers)
      .send({ email, password })
      .expect(201);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.profile.deleteMany({
        where: { user: { email: { endsWith: suffix } } },
      });
      await prisma.user.deleteMany({ where: { email: { endsWith: suffix } } });
    }
    await app?.close();
    await prisma?.$disconnect();
  });

  it('restricts browser origins and signup roles, and publishes the session contract', async () => {
    const api = request(base);
    const preflight = await api
      .options(authPath + 'signin')
      .set('Origin', 'https://untrusted.example.invalid')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    await api
      .post(authPath + 'signup')
      .set(headers)
      .set('Origin', 'https://untrusted.example.invalid')
      .send({ email, password })
      .expect(403);
    await api
      .post(authPath + 'signup')
      .send({ email, password })
      .expect(403);
    await api
      .post(authPath + 'signup')
      .set(headers)
      .send({ email, password, role: 'ADMIN' })
      .expect(400);
    const signupEmail = 'signup-' + suffix;
    const signup = await api
      .post(authPath + 'signup')
      .set(headers)
      .send({ email: signupEmail, password })
      .expect(201);
    refreshCookie(signup);
    expect(signup.headers['cache-control']).toBe('private, no-store');
    expect(signup.body.data.token).toEqual({
      accessToken: expect.any(String),
      sessionId: expect.any(String),
    });
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { email: signupEmail } }))
        .role,
    ).toBe('USER');

    const { body: docs } = await api
      .get('/v1/documentations/openapi.json')
      .expect(200);
    expect(
      Object.keys(docs.components.schemas.Tokens.properties).sort(),
    ).toEqual(['accessToken', 'sessionId']);
    expect(
      docs.paths[authPath + 'refresh-token'].post.responses['200'].headers[
        'Set-Cookie'
      ],
    ).toBeDefined();
    expect(docs.paths[authPath + 'refresh-token'].post.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'X-Batgram-Session', required: true }),
      ]),
    );
    await api
      .post(authPath + 'request-otp')
      .send({ mobileNumber: 'test' })
      .expect(410);
    await api
      .post(authPath + 'verify-otp')
      .send({ userId: 1, code: '000000' })
      .expect(410);
  });

  it('rejects invalid sign-ins, rotates exactly once, and revokes only the current session', async () => {
    const api = request(base);
    const signin = () =>
      api
        .post(authPath + 'signin')
        .set(headers)
        .send({ email, password });
    const missing = await api
      .post(authPath + 'signin')
      .set(headers)
      .send({ email: 'missing-' + suffix, password })
      .expect(401);
    const wrong = await api
      .post(authPath + 'signin')
      .set(headers)
      .send({ email, password: password + '!' })
      .expect(401);
    expect(wrong.body.message).toBe(missing.body.message);

    const other = await signin().expect(200);
    const signedIn = await signin().expect(200);
    const firstCookie = refreshCookie(signedIn);
    const { accessToken, sessionId } = signedIn.body.data;
    const userInfo = (token: string) =>
      api.get(authPath + 'user-info').auth(token, { type: 'bearer' });
    await userInfo(accessToken).expect(200);
    const refresh = (cookie: string, id = sessionId) =>
      api
        .post(authPath + 'refresh-token')
        .set(headers)
        .set('X-Session-Id', id)
        .set('Cookie', cookie);

    await refresh(firstCookie, other.body.data.sessionId).expect(401);
    await api
      .post(authPath + 'refresh-token')
      .set(headers)
      .send({ refreshToken: firstCookie.split('=')[1] })
      .expect(401);
    const responses = await Promise.all([
      refresh(firstCookie),
      refresh(firstCookie),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 401,
    ]);
    const rotated = responses.find((response) => response.status === 200)!;
    const secondCookie = refreshCookie(rotated);
    expect(secondCookie).not.toBe(firstCookie);
    expect(rotated.body).toEqual({
      accessToken: expect.any(String),
      sessionId,
    });
    await refresh(firstCookie).expect(401);

    const blocked = io(base + '/chat', {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Origin: 'https://untrusted.example.invalid' },
      auth: { token: accessToken },
    });
    try {
      await once(blocked, 'connect_error');
    } finally {
      blocked.disconnect();
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const shortToken = await app.get(JwtService).signAsync(
      { sub: user.id, sid: sessionId },
      {
        ...accessJwt,
        secret: process.env.JWT_SECRET,
        expiresIn: '4s',
      },
    );
    const socket = io(base + '/chat', {
      transports: ['websocket'],
      reconnection: false,
      auth: { token: shortToken },
    });
    try {
      await Promise.all([
        once(socket, 'connect'),
        once(socket, 'session:expiring'),
      ]);
      const socketId = socket.id;
      const renew = (token: string) =>
        socket.timeout(1000).emitWithAck('session:renew', { token });
      expect(await renew(other.body.data.accessToken)).toEqual({ ok: false });
      expect(await renew(rotated.body.accessToken)).toEqual({ ok: true });
      await new Promise((resolve) => setTimeout(resolve, 4100));
      expect(socket.id).toBe(socketId);
      expect(socket.connected).toBe(true);
      const disconnect = once(socket, 'disconnect');
      await api
        .post(authPath + 'logout')
        .set(headers)
        .set('X-Session-Id', sessionId)
        .set('Cookie', secondCookie)
        .expect(200);
      await disconnect;
    } finally {
      socket.disconnect();
    }
    await refresh(secondCookie).expect(401);
    await userInfo(accessToken).expect(401);
    await userInfo(rotated.body.accessToken).expect(401);
    await userInfo(other.body.data.accessToken).expect(200);
    await prisma.authSession.update({
      where: { id: other.body.data.sessionId },
      data: { expiresAt: new Date(0) },
    });
    await userInfo(other.body.data.accessToken).expect(401);
    await refresh(refreshCookie(other), other.body.data.sessionId).expect(401);
  });

  it('lists owned devices and revokes just the selected session, its sockets and push registration', async () => {
    const api = request(base);
    const signin = (agent: string) =>
      api
        .post(authPath + 'signin')
        .set(headers)
        .set('User-Agent', agent)
        .send({ email, password })
        .expect(200);
    const desktop = await signin(
      'Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36',
    );
    const phone = await signin(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile Safari/604.1',
    );
    const desktopSession = desktop.body.data;
    const phoneSession = phone.body.data;
    const list = (token: string) =>
      api.get(authPath + 'sessions').auth(token, { type: 'bearer' });
    const revoke = (id: string, token = desktopSession.accessToken) =>
      api.delete(authPath + 'sessions/' + id).auth(token, { type: 'bearer' });
    const foreign = await prisma.user.create({
      data: { email: 'foreign-device-' + suffix },
    });
    const otherAccount = await app.get(AuthTokenService).signToken(foreign.id);
    const expired = await app
      .get(AuthTokenService)
      .signToken(
        (await prisma.user.findUniqueOrThrow({ where: { email } })).id,
      );
    await prisma.authSession.update({
      where: { id: expired.sessionId },
      data: { expiresAt: new Date(0) },
    });

    await api.get(authPath + 'sessions').expect(401);
    const listed = await list(desktopSession.accessToken).expect(200);
    expect(listed.headers['cache-control']).toBe('private, no-store');
    expect(
      listed.body.map((session: { id: string }) => session.id),
    ).not.toContain(otherAccount.sessionId);
    expect(
      listed.body.map((session: { id: string }) => session.id),
    ).not.toContain(expired.sessionId);
    expect(listed.body).toEqual(
      expect.arrayContaining([
        {
          id: desktopSession.sessionId,
          deviceName: 'Chrome on Windows',
          lastActiveAt: expect.any(String),
          expiresAt: expect.any(String),
          current: true,
        },
        {
          id: phoneSession.sessionId,
          deviceName: 'Safari on iOS',
          lastActiveAt: expect.any(String),
          expiresAt: expect.any(String),
          current: false,
        },
      ]),
    );
    const phoneList = await list(phoneSession.accessToken).expect(200);
    expect(
      phoneList.body.find((session: { current: boolean }) => session.current)
        .id,
    ).toBe(phoneSession.sessionId);

    await revoke('invalid').expect(400);
    await revoke(desktopSession.sessionId).expect(403);
    await revoke(otherAccount.sessionId).expect(404);
    await list(otherAccount.accessToken).expect(200);

    const installationId = randomUUID();
    await api
      .put('/api/v1/notifications/subscription')
      .auth(phoneSession.accessToken, { type: 'bearer' })
      .send({ installationId, token: 'test-device-token-' + installationId })
      .expect(200);

    const connect = (token: string) =>
      io(base + '/chat', {
        transports: ['websocket'],
        reconnection: false,
        auth: { token },
      });
    const desktopSocket = connect(desktopSession.accessToken);
    const phoneSocket = connect(phoneSession.accessToken);
    try {
      await Promise.all([
        once(desktopSocket, 'connect'),
        once(phoneSocket, 'connect'),
      ]);
      const revoked = once(phoneSocket, 'session:revoked');
      const disconnected = once(phoneSocket, 'disconnect');
      await revoke(phoneSession.sessionId).expect(204);
      await Promise.all([revoked, disconnected]);
      expect(desktopSocket.connected).toBe(true);
    } finally {
      desktopSocket.disconnect();
      phoneSocket.disconnect();
    }
    await list(phoneSession.accessToken).expect(401);
    await api
      .post(authPath + 'refresh-token')
      .set(headers)
      .set('Cookie', refreshCookie(phone))
      .expect(401);
    const surviving = await list(desktopSession.accessToken).expect(200);
    await api
      .post(authPath + 'refresh-token')
      .set(headers)
      .set('Cookie', refreshCookie(desktop))
      .expect(200);
    expect(
      surviving.body.map((session: { id: string }) => session.id),
    ).not.toContain(phoneSession.sessionId);
    expect(
      await prisma.pushSubscription.count({ where: { installationId } }),
    ).toBe(0);
  });

  it('returns a minimal contact search and hides private fields outside shared chats', async () => {
    const contact = await prisma.user.create({
      data: {
        email: 'contact-' + suffix,
        phoneNumber: '+' + Date.now(),
        profile: { create: { address: 'Private address' } },
      },
    });
    const viewer = await prisma.user.findUniqueOrThrow({ where: { email } });
    const { accessToken } = await app
      .get(AuthTokenService)
      .signToken(viewer.id);
    const api = request(base);
    const search = (value: string) =>
      api
        .post('/api/v1/realtime/search-user')
        .auth(accessToken, { type: 'bearer' })
        .send({ search: value });
    await search('  a  ').expect(400);
    expect((await search('%%%').expect(200)).body.data).toEqual([]);
    const { body } = await search('contact-' + suffix).expect(200);
    expect(body.data).toEqual([
      {
        id: contact.id,
        email: contact.email,
        profile: {
          id: expect.any(Number),
          firstname: null,
          lastname: null,
          avatarId: null,
        },
      },
    ]);
    const result = await api
      .get('/api/v1/realtime/user/' + contact.id)
      .auth(accessToken, { type: 'bearer' })
      .expect(200);
    expect(result.body.data).toMatchObject({
      phoneNumber: null,
      profile: { address: null },
    });
  });
});
