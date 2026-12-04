import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { AuthTokenService } from '../src/modules/auth/token.service';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/libs/db/prisma/prisma.service';
import { setupApiDocumentation } from '../src/documentation/setup';

describe('message search with PostgreSQL and authenticated HTTP', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const users: number[] = [];
  const chats: number[] = [];
  const tokens: string[] = [];
  let target: number;
  let otherTarget: number;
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
    setupApiDocumentation(app);
    await app.init();
    prisma = app.get(PrismaService);
    for (let i = 0; i < 3; i++) {
      const user = await prisma.user.create({
        data: {
          email: `search-${Date.now()}-${i}@example.invalid`,
          profile: { create: { firstname: `Searcher ${i}` } },
        },
      });
      users.push(user.id);
      tokens.push((await app.get(AuthTokenService).signToken(user.id)).accessToken);
    }
    for (const isGroup of [false, true]) {
      const chat = await prisma.chat.create({
        data: {
          isGroup,
          name: isGroup ? 'Search test group' : null,
          participants: {
            create: users.slice(0, 2).map((userId) => ({ userId })),
          },
        },
      });
      chats.push(chat.id);
      await prisma.message.createMany({
        data: Array.from({ length: 150 }, (_, index) => ({
          chatId: chat.id,
          senderId: users[index % 2],
          content:
            index % 2
              ? `needle متن فارسی searchable ${index}`
              : `Regular message ${index}`,
        })),
      });
      await prisma.message.create({
        data: {
          chatId: chat.id,
          senderId: users[0],
          kind: 'MEMBER_LEFT',
          content: 'needle searchable activity',
        },
      });
      await prisma.message.create({
        data: {
          chatId: chat.id,
          senderId: users[0],
          content: 'literal 100%_complete',
        },
      });
      const middle = await prisma.message.findFirstOrThrow({
        where: { chatId: chat.id },
        orderBy: { id: 'asc' },
        skip: 60,
      });
      if (isGroup) otherTarget = middle.id;
      else target = middle.id;
    }
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.uploadFile.deleteMany({ where: { chatId: { in: chats } } });
      await prisma.message.deleteMany({ where: { chatId: { in: chats } } });
      await prisma.chatParticipant.deleteMany({
        where: { chatId: { in: chats } },
      });
      await prisma.chat.deleteMany({ where: { id: { in: chats } } });
      await prisma.profile.deleteMany({ where: { userId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });
  const get = (chat: number, suffix: string, user = 0) =>
    request(app.getHttpServer())
      .get(`/api/v1/realtime/polling/${chat}/${suffix}`)
      .auth(tokens[user], { type: 'bearer' });

  it('documents the sidebar search contract in OpenAPI', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/documentations/openapi.json').expect(200);
    const search = response.body.paths['/api/v1/realtime/search'].get;
    expect(search.security).toContainEqual({ bearer: [] });
    expect(search.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'q', required: true }),
      expect.objectContaining({ name: 'beforeId', required: false }),
    ]));
    expect(Object.keys(search.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '429', '503']));
    expect(response.body.components.schemas.SidebarSearch.properties.people.maxItems).toBe(5);
  });

  it('searches the sidebar by username and approximate message text with personal visibility', async () => {
    const term = 'karish nemishe kard';
    const username = 'karish_nemishe_kard';
    await prisma.user.update({ where: { id: users[2] }, data: { username } });
    await prisma.user.update({
      where: { id: users[1] },
      data: { username: 'karish_nemishe_kard_friend' },
    });
    const hiddenChat = await prisma.chat.create({
      data: {
        isGroup: true,
        name: term,
        participants: { create: { userId: users[0], hidden: true } },
      },
    });
    const privateChat = await prisma.chat.create({
      data: {
        isGroup: true,
        name: term,
        participants: { create: { userId: users[2] } },
      },
    });
    chats.push(hiddenChat.id, privateChat.id);
    await prisma.message.createMany({
      data: Array.from({ length: 22 }, (_, i) => ({
        chatId: chats[i % 2],
        senderId: users[i % 2],
        content: i % 2 ? 'karish ke nemishe kard' : term,
      })),
    });
    await prisma.message.create({
      data: {
        chatId: chats[0], senderId: users[1],
        content: term + ' hidden message',
        hiddenFor: { create: { userId: users[0] } },
      },
    });
    await prisma.message.createMany({
      data: [hiddenChat.id, privateChat.id].map((chatId) => ({
        chatId, senderId: chatId === privateChat.id ? users[2] : users[0],
        content: term + ' private conversation',
      })),
    });
    await prisma.chatParticipant.update({
      where: { userId_chatId: { userId: users[0], chatId: hiddenChat.id } },
      data: { hidden: true },
    });

    const sidebar = () => request(app.getHttpServer()).get('/api/v1/realtime/search');
    await sidebar().query({ q: term }).expect(401);
    const search = (q: string, beforeId?: number) =>
      sidebar().auth(tokens[0], { type: 'bearer' }).query(
        beforeId === undefined ? { q } : { q, beforeId },
      );
    await search('ab').expect(400);
    const first = (await search(term).expect(200)).body.data;
    expect(first.chats).toEqual([expect.objectContaining({ chatId: chats[0] })]);
    expect(first.people).toEqual([expect.objectContaining({ id: users[2], username })]);
    expect(first.messages).toHaveLength(20);
    expect(first.nextCursor).toBe(first.messages.at(-1).id);
    expect(first.messages.some((hit: { content: string }) =>
      hit.content === 'karish ke nemishe kard',
    )).toBe(true);

    const next = (await search(term, first.nextCursor).expect(200)).body.data;
    expect(next).toMatchObject({ chats: [], people: [], nextCursor: null });
    expect(next.messages).toHaveLength(2);
    const hits = [...first.messages, ...next.messages];
    expect(new Set(hits.map((hit) => hit.id)).size).toBe(22);
    expect(hits.every((hit) => [chats[0], chats[1]].includes(hit.chatId) &&
      [term, 'karish ke nemishe kard'].includes(hit.content))).toBe(true);
    expect((await search('karish nemshe kard').expect(200)).body.data.people)
      .toEqual([expect.objectContaining({ username })]);
  });

  it('requires authentication and current chat membership for both endpoints', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/realtime/polling/${chats[0]}/search?q=needle`)
      .expect(401);
    await get(chats[0], 'search?q=needle', 2).expect(403);
    await get(chats[0], `window?aroundId=${target}`, 2).expect(403);
  });
  it.each([0, 1])(
    'searches every text message in chat %s, paginates without overlap and excludes activity',
    async (index) => {
      const first = await get(chats[index], 'search?q=NEEDLE').expect(200);
      expect(first.body.data.messages).toHaveLength(20);
      expect(
        first.body.data.messages.every(
          (m) => m.chatId === chats[index] && !m.content.includes('activity'),
        ),
      ).toBe(true);
      expect(first.body.data.messages[0].sender.profile.firstname).toMatch(
        /Searcher/,
      );
      const second = await get(
        chats[index],
        `search?q=needle&beforeId=${first.body.data.nextCursor}`,
      ).expect(200);
      expect(second.body.data.messages).toHaveLength(20);
      expect(
        new Set(
          [...first.body.data.messages, ...second.body.data.messages].map(
            (m) => m.id,
          ),
        ).size,
      ).toBe(40);
      const persian = await get(
        chats[index],
        `search?q=${encodeURIComponent('فارسی')}`,
      ).expect(200);
      expect(persian.body.data.messages.length).toBeGreaterThan(0);
    },
  );
  it('treats SQL and LIKE metacharacters as literal input', async () => {
    const literal = await get(
      chats[0],
      `search?q=${encodeURIComponent('100%_complete')}`,
    ).expect(200);
    expect(literal.body.data.messages).toHaveLength(1);
    const injection = await get(
      chats[0],
      `search?q=${encodeURIComponent("needle' OR true --")}`,
    ).expect(200);
    expect(injection.body.data.messages).toHaveLength(0);
  });
  it('finds a captionless music message by title or artist within its chat', async () => {
    const track = { title: 'Pacific', artist: 'Whitewildbear' };
    const message = await prisma.message.create({
      data: {
        chatId: chats[0],
        senderId: users[0],
        content: '',
        attachments: {
          create: {
            ...track,
            chatId: chats[0],
            ownerId: users[0],
            storageKey: `search-test-${chats[0]}.mp3`,
            kind: 'MUSIC',
            mimeType: 'audio/mpeg',
            size: 1,
            width: 0,
            height: 0,
          },
        },
      },
    });
    for (const term of ['PACIFIC', 'wildbear']) {
      const hit = await get(chats[0], `search?q=${term}`).expect(200);
      expect(hit.body.data.messages).toMatchObject([
        { id: message.id, content: '', music: [track] },
      ]);
      const other = await get(chats[1], `search?q=${term}`).expect(200);
      expect(other.body.data.messages).toEqual([]);
    }
  });
  it('loads a bounded context around an old message and traverses both directions without gaps', async () => {
    const context = (
      await get(chats[0], `window?aroundId=${target}`).expect(200)
    ).body.data;
    expect(context.messages).toHaveLength(50);
    expect(context.messages.some((m) => m.id === target)).toBe(true);
    const before = (
      await get(chats[0], `window?beforeId=${context.beforeId}`).expect(200)
    ).body.data;
    const after = (
      await get(chats[0], `window?afterId=${context.afterId}`).expect(200)
    ).body.data;
    const ids = [
      ...before.messages,
      ...context.messages,
      ...after.messages,
    ].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const actual = await prisma.message.findMany({
      where: { chatId: chats[0], id: { gte: ids[0], lte: ids.at(-1) } },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    expect(ids).toEqual(actual.map((m) => m.id));
    expect(
      await prisma.messageReadStatus.count({
        where: { message: { chatId: chats[0] } },
      }),
    ).toBe(0);
  });
  it('validates search bounds and prevents cross-chat context access', async () => {
    await get(chats[0], 'search?q=ab').expect(400);
    await get(chats[0], 'search?q=%25%25%25').expect(400);
    await get(chats[0], 'search?q=needle&beforeId=-1').expect(400);
    await get(chats[0], `window?aroundId=${target}&beforeId=${target}`).expect(
      400,
    );
    await get(chats[0], `window?aroundId=${otherTarget}`).expect(404);
  });
  it('has a usable trigram index for literal substring search', async () => {
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw<
        any[]
      >`EXPLAIN (FORMAT JSON) SELECT "id" FROM "Message" WHERE "kind" = 'TEXT' AND "content" ILIKE '%searchable%'`;
    });
    expect(JSON.stringify(plan)).toContain('Message_text_search_trgm_idx');
  });

  it('can use the sidebar trigram index for literal and approximate message lookups', async () => {
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw`
        EXPLAIN (FORMAT JSON) SELECT id FROM "Message"
        WHERE kind = 'TEXT'
          AND (sidebar_search_text(content) LIKE '%karish nemishe kard%'
            OR sidebar_search_text(content) %> 'karish nemishe kard')
      `;
    });
    expect(JSON.stringify(plan)).toContain('Message_sidebar_content_trgm_idx');
  });

  it('finds rare text beyond the recent page in a larger history with bounded results', async () => {
    await prisma.message.createMany({
      data: Array.from({ length: 6000 }, (_, index) => ({
        chatId: chats[1],
        senderId: users[0],
        content:
          index < 5
            ? `rarebenchmarkneedle ${index}`
            : `Benchmark ordinary message ${index}`,
      })),
    });
    const started = performance.now();
    const result = await get(chats[1], 'search?q=rarebenchmarkneedle').expect(
      200,
    );
    expect(result.body.data.messages).toHaveLength(5);
    expect(result.body.data.nextCursor).toBeNull();
    console.info(
      `Search fixture: 6,152 messages, 5 hits, HTTP ${Math.round(performance.now() - started)} ms`,
    );
  });
  it('groups calendar dates in the requested timezone and returns the first message of each day', async () => {
    const chat = await prisma.chat.create({
      data: {
        isGroup: true,
        name: 'Calendar fixture',
        participants: { create: { userId: users[0] } },
      },
    });
    chats.push(chat.id);
    const timestamps = [
      '2026-10-31T20:29:59Z',
      '2026-10-31T20:30:00Z',
      '2026-11-03T20:29:59Z',
      '2026-11-03T20:30:00Z',
      '2026-11-03T21:00:00Z',
    ];
    const ids: number[] = [];
    for (const timestamp of timestamps)
      ids.push(
        (
          await prisma.message.create({
            data: {
              chatId: chat.id,
              senderId: users[0],
              content: 'Calendar boundary',
              createdAt: new Date(timestamp),
            },
          })
        ).id,
      );
    const range = new URLSearchParams({
      from: '2026-10-31T20:30:00Z',
      to: '2026-11-30T20:30:00Z',
      timeZone: 'Asia/Tehran',
    });
    const result = await get(chat.id, `days?${range}`).expect(200);
    expect(result.body.data.days).toEqual([
      { date: '2026-11-01', messageId: ids[1] },
      { date: '2026-11-03', messageId: ids[2] },
      { date: '2026-11-04', messageId: ids[3] },
    ]);
    const context = await get(chat.id, `window?aroundId=${ids[3]}`).expect(200);
    expect(context.body.data.messages.some((m) => m.id === ids[3])).toBe(true);
    await get(chat.id, `days?${range}`, 2).expect(403);
    const plan = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
      return tx.$queryRaw<
        any[]
      >`EXPLAIN (FORMAT JSON) SELECT "id" FROM "Message" WHERE "chatId" = ${chat.id} AND "createdAt" >= '2026-11-01'::timestamp ORDER BY "createdAt", "id" LIMIT 1`;
    });
    expect(JSON.stringify(plan)).toContain('Message_chatId_createdAt_id_idx');
  });
  it('rejects invalid calendar ranges and time zones', async () => {
    const range = new URLSearchParams({
      from: '2026-11-01T00:00:00Z',
      to: '2026-12-01T00:00:00Z',
      timeZone: 'Not/AZone',
    });
    await get(chats[0], `days?${range}`).expect(400);
    range.set('timeZone', 'UTC');
    range.set('to', '2027-01-01T00:00:00Z');
    await get(chats[0], `days?${range}`).expect(400);
    range.set('to', '2026-10-01T00:00:00Z');
    await get(chats[0], `days?${range}`).expect(400);
  });
  it('revokes search and context access immediately when group membership is removed', async () => {
    await prisma.chatParticipant.delete({
      where: { userId_chatId: { userId: users[1], chatId: chats[1] } },
    });
    await get(chats[1], 'search?q=needle', 1).expect(403);
    await get(chats[1], `window?aroundId=${otherTarget}`, 1).expect(403);
  });
});
