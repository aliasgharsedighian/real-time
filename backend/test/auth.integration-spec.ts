import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PasswordAuthDisabledGuard } from '../src/modules/auth/password-auth.guard';
import { CreateUserService } from '../src/modules/auth/commands/create-user/create-user.service';
import * as argon from 'argon2';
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
const otpMobiles = ['09120001237', '09300001237', '09300001238', '09300001239'];
const otpPhones = otpMobiles.map((mobile) => '+98' + mobile.slice(1));
const staffEmail = 'otp-staff-' + suffix;
const previousOtpKey = process.env.PHONE_OTP_KEY;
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
    process.env.PHONE_OTP_KEY = 'de'.repeat(32);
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
    const api = request(base);
    for (const route of ['signin', 'signup'])
      await api.post(authPath + route).set(headers).send({ email, password }).expect(410);

    // Keep regression coverage of the preserved password handlers.
    jest.spyOn(PasswordAuthDisabledGuard.prototype, 'canActivate').mockReturnValue(true);
    await app.get(CreateUserService).execute({ email, password });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.phonePasswordGrant.deleteMany({ where: { phoneNumber: { in: otpPhones } } });
      await prisma.phoneLoginOtp.deleteMany({ where: { phoneNumber: { in: otpPhones } } });
      await prisma.adminAudit.deleteMany({ where: { staff: { email: staffEmail } } });
      await prisma.adminSession.deleteMany({ where: { staff: { email: staffEmail } } });
      await prisma.adminStaff.deleteMany({ where: { email: staffEmail } });
      await prisma.profile.deleteMany({ where: { user: { phoneNumber: { in: otpPhones } } } });
      await prisma.user.deleteMany({ where: { phoneNumber: { in: otpPhones } } });
      await prisma.profile.deleteMany({
        where: { user: { email: { endsWith: suffix } } },
      });
      await prisma.user.deleteMany({ where: { email: { endsWith: suffix } } });
    }
    await app?.close();
    await prisma?.$disconnect();
    jest.restoreAllMocks();
    if (previousOtpKey === undefined) delete process.env.PHONE_OTP_KEY;
    else process.env.PHONE_OTP_KEY = previousOtpKey;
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
    expect(docs.paths[authPath + 'verify-otp'].post.responses['200'].headers['Set-Cookie']).toBeDefined();
    expect(docs.paths['/api/v1/admin/otp/{id}/reveal'].post.security).toEqual([{ staff: [] }]);
  });

  it('issues a private OTP, binds it to a number, and creates exactly one session', async () => {
    const api = request(base);

    const staff = await prisma.adminStaff.create({
      data: { email: staffEmail, name: 'OTP test', isSuperAdmin: true, passwordHash: await argon.hash(password) },
    });
    const adminPath = '/api/v1/admin/otp';
    const admin = (await api.post('/api/v1/admin/sessions').send({ email: staffEmail, password }).expect(200)).body.token;
    const queue = () => api.get(adminPath).auth(admin, { type: 'bearer' });
    const reveal = (id: string) => api.post(`${adminPath}/${id}/reveal`).auth(admin, { type: 'bearer' });
    const ask = (mobileNumber: string, intent = 'login') =>
      api.post(authPath + 'request-otp').set(headers).send({ mobileNumber, intent });
    const signIn = (mobileNumber: string, password: string) =>
      api.post(authPath + 'phone/password/login').set(headers).send({ mobileNumber, password });
    const complete = (grantId: string, next: string, verified?: { headers: Record<string, unknown> }) => {
      const http = api.post(authPath + 'phone/password/complete').set(headers);
      if (verified) {
        const cookies = verified.headers['set-cookie'] as string[];
        expect(cookies[0]).toContain('HttpOnly');
        expect(cookies[0]).toContain('SameSite=Strict');
        http.set('Cookie', cookies[0].split(';')[0]);
      }
      return http.send({ grantId, password: next, confirmPassword: next });
    };
    const verify = (mobileNumber: string, challengeId: string, code: string) =>
      api.post(authPath + 'verify-otp').set(headers).send({ mobileNumber, challengeId, code });

    await api.get(adminPath).expect(401);
    await api.post(authPath + 'request-otp').send({ mobileNumber: otpPhones[0] }).expect(403);
    await ask('not a number').expect(400);
    const existing = await prisma.user.create({
      data: { phoneNumber: otpPhones[0], profile: { create: { firstname: 'Existing', lastname: '' } } },
    });
    const requestOtp = await ask('۰۹۱۲۰۰۰۱۲۳۷').expect(200);
    expect(requestOtp.body.data).toEqual({ step: 'otp', challengeId: expect.any(String), expiresAt: expect.any(String) });
    const id = requestOtp.body.data.challengeId;
    await prisma.phoneLoginOtp.update({
      where: { id },
      data: { attempts: 1, lastRequestedAt: new Date(Date.parse(requestOtp.body.data.expiresAt) - 241_000) },
    });
    const resumed = await ask(otpMobiles[0]).expect(200);
    expect(resumed.body.data).toEqual(requestOtp.body.data);
    const preserved = await prisma.phoneLoginOtp.findUniqueOrThrow({ where: { id } });
    expect(preserved.attempts).toBe(1);
    expect(preserved.lastRequestedAt.getTime()).toBe(Date.parse(requestOtp.body.data.expiresAt) - 241_000);
    const pending = (await queue().expect(200)).body.data.find((row) => row.id === id);
    expect(pending).toMatchObject({ phoneNumber: otpMobiles[0] });
    expect(Date.parse(pending.expiresAt) - Date.parse(pending.createdAt)).toBe(180_000);
    expect(pending).not.toHaveProperty('code');
    const { code } = (await reveal(id).expect(200)).body;
    expect(code).toMatch(/^\d{6}$/);
    expect((await prisma.phoneLoginOtp.findUniqueOrThrow({ where: { id } })).sealedCode).not.toContain(code);
    expect(await prisma.adminAudit.count({ where: { staffId: staff.id, action: 'otp.revealed', target: id } })).toBe(1);
    await verify(otpMobiles[1], id, code).expect(401);
    const results = await Promise.all([verify(otpMobiles[0], id, code), verify(otpMobiles[0], id, code)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 401]);
    const verified = results.find((result) => result.status === 200)!;
    expect(verified.body.data).not.toHaveProperty('accessToken');
    expect(await prisma.authSession.count({ where: { userId: existing.id } })).toBe(0);
    const grantId = verified.body.data.grantId;
    await complete(grantId, password).expect(401);
    const success = await complete(grantId, password, verified).expect(200);
    refreshCookie(success);
    await complete(grantId, password, verified).expect(401);
    const profile = await api.get(authPath + 'user-info').auth(success.body.data.accessToken, { type: 'bearer' }).expect(200);
    expect(profile.body.data.id).toBe(existing.id);
    await api.get(adminPath).auth(success.body.data.accessToken, { type: 'bearer' }).expect(401);
    await reveal(id).expect(404);

    const newId = (await ask(otpMobiles[1]).expect(200)).body.data.challengeId;
    expect(await prisma.user.count({ where: { phoneNumber: otpPhones[1] } })).toBe(0);
    const newCode = (await reveal(newId).expect(200)).body.code;
    const signup = await verify(otpMobiles[1], newId, newCode).expect(200);
    expect(await prisma.user.count({ where: { phoneNumber: otpPhones[1] } })).toBe(0);
    await complete(signup.body.data.grantId, password, signup).expect(200);
    const created = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: otpPhones[1] } });
    expect(created).toMatchObject({ email: null, password: expect.any(String), role: 'USER' });

    expect((await ask(otpMobiles[0]).expect(200)).body.data).toEqual({ step: 'password' });
    await prisma.phoneLoginOtp.deleteMany({ where: { id } });
    const resetId = (await ask(otpMobiles[0], 'reset').expect(200)).body.data.challengeId;
    const resetCode = (await reveal(resetId).expect(200)).body.code;
    await verify(otpMobiles[0], resetId, resetCode === '000000' ? '000001' : '000000').expect(401);
    await complete(randomUUID(), 'new-test-password').expect(401);
    const oldSession = await signIn(otpMobiles[0], password).expect(200);
    const reset = await verify(otpMobiles[0], resetId, resetCode).expect(200);
    await signIn(otpMobiles[0], password).expect(200);
    await complete(reset.body.data.grantId, 'new-test-password', reset).expect(200);
    await api.get(authPath + 'user-info').auth(oldSession.body.data.accessToken, { type: 'bearer' }).expect(401);
    await signIn(otpMobiles[0], password).expect(401);
    const current = await signIn(otpMobiles[0], 'new-test-password').expect(200);
    const other = await signIn(otpMobiles[0], 'new-test-password').expect(200);
    const checkSession = (accessToken: string) =>
      api.get(authPath + 'user-info').auth(accessToken, { type: 'bearer' });
    const change = (currentPassword: string, confirmPassword = 'settings-test-password') =>
      api.patch(authPath + 'password').auth(current.body.data.accessToken, { type: 'bearer' })
        .send({ currentPassword, password: 'settings-test-password', confirmPassword });

    await api.patch(authPath + 'password').send({
      currentPassword: 'new-test-password', password: 'settings-test-password', confirmPassword: 'settings-test-password',
    }).expect(401);
    await change('incorrect-password').expect(400);
    await change('new-test-password', 'different-password').expect(400);
    await checkSession(other.body.data.accessToken).expect(200);
    await change('new-test-password').expect(204);
    await checkSession(current.body.data.accessToken).expect(200);
    await checkSession(other.body.data.accessToken).expect(401);
    await signIn(otpMobiles[0], 'new-test-password').expect(401);
    await signIn(otpMobiles[0], 'settings-test-password').expect(200);

    const limitedId = (await ask(otpMobiles[2]).expect(200)).body.data.challengeId;
    const limitedCode = (await reveal(limitedId).expect(200)).body.code;
    const wrong = limitedCode === '000000' ? '000001' : '000000';
    for (let attempt = 0; attempt < 5; attempt++)
      await verify(otpMobiles[2], limitedId, wrong).expect(401);
    await verify(otpMobiles[2], limitedId, limitedCode).expect(401);
    await reveal(limitedId).expect(404);

    const expiredId = (await ask(otpMobiles[3]).expect(200)).body.data.challengeId;
    const expiredCode = (await reveal(expiredId).expect(200)).body.code;
    await prisma.phoneLoginOtp.update({ where: { id: expiredId }, data: { expiresAt: new Date(0) } });
    await reveal(expiredId).expect(404);
    await verify(otpMobiles[3], expiredId, expiredCode).expect(401);
    expect(await prisma.phoneLoginOtp.findUnique({ where: { id: expiredId } })).toBeNull();

    const expiredInBackground = (await ask(otpMobiles[3]).expect(200)).body.data.challengeId;
    expect(expiredInBackground).not.toBe(expiredId);
    await prisma.phoneLoginOtp.update({ where: { id: expiredInBackground }, data: { expiresAt: new Date(0) } });
    const deadline = Date.now() + 8_000;
    while (await prisma.phoneLoginOtp.findUnique({ where: { id: expiredInBackground } })) {
      expect(Date.now()).toBeLessThan(deadline);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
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
        username: 'contact_' + suffix.slice(0, 8),
        phoneNumber: '+' + Date.now(),
        profile: { create: { firstname: 'كيان', lastname: 'Mirzakhani', address: 'Private address' } },
      },
    });
    const viewer = await prisma.user.findUniqueOrThrow({ where: { email } });
    const { accessToken } = await app
      .get(AuthTokenService)
      .signToken(viewer.id);
    const api = request(base);
    const searchPath = '/api/v1/realtime/search-user';
    const { body: docs } = await api.get('/v1/documentations/openapi.json').expect(200);
    const contract = docs.paths[searchPath].post;
    expect(contract.security).toContainEqual({ bearer: [] });
    expect(Object.keys(contract.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '429', '503']));
    expect(docs.components.schemas.FindUserRequestDto.properties.search).toMatchObject({
      minLength: 3,
      maxLength: 161,
    });
    const search = (value: string) =>
      api
        .post(searchPath)
        .auth(accessToken, { type: 'bearer' })
        .send({ search: value });
    const info = await api.get(authPath + 'user-info').auth(accessToken, { type: 'bearer' }).expect(200);
    expect(info.body.data.profileComplete).toBe(false);
    const complete = (input: object) =>
      api.put(authPath + 'profile/details').auth(accessToken, { type: 'bearer' }).send(input);
    const details = { firstname: '  Sara ', lastname: 'Ahmadi', username: 'PROFILE_' + suffix.slice(0, 8) };
    await complete({ ...details, firstname: '  ' }).expect(400);
    await complete({ ...details, username: contact.username!.toUpperCase() }).expect(409);
    await complete({ ...details, birthDate: '2000-02-30' }).expect(400);
    const saved = await complete({ ...details, birthDate: '2000-02-29', bio: '  Hello!  ' }).expect(200);
    expect(saved.body.data).toMatchObject({
      username: details.username.toLowerCase(), profileComplete: true,
      profile: { firstname: 'Sara', lastname: 'Ahmadi', birthDate: '2000-02-29T00:00:00.000Z', bio: 'Hello!' },
    });
    const contactToken = await app.get(AuthTokenService).signToken(contact.id);
    const publicProfile = await api.get('/api/v1/realtime/user/' + viewer.id)
      .auth(contactToken.accessToken, { type: 'bearer' }).expect(200);
    expect(publicProfile.body.data.profile).not.toHaveProperty('birthDate');
    expect(publicProfile.body.data).not.toHaveProperty('email');

    await search('  a  ').expect(400);
    await search('%%%').expect(400);
    await search(contact.email!).expect(400);
    for (const name of ['کیان', 'Mirzakhni', 'کیان Mirzakhani']) {
      const { body } = await search(name).expect(200);
      expect(body.data).toEqual(expect.arrayContaining([expect.objectContaining({ id: contact.id })]));
    }
    for (const username of ['contactz', 'contac__', '@Mirzakhani']) {
      const { body } = await search(username).expect(200);
      expect(body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: contact.id })]));
    }
    const { body } = await search(' @CONTACT_' + suffix.slice(0, 8) + ' ').expect(200);
    expect(body.data).toEqual([
      {
        id: contact.id,
        username: contact.username,
        profile: {
          id: expect.any(Number),
          firstname: 'كيان',
          lastname: 'Mirzakhani',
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
