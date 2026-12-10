import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/libs/db/prisma/prisma.service';
import { SearchMessagesDto } from './message-search.dto';
import { visibleMessageSql } from './message-visibility';

const pageSize = 20;

export interface SearchChat {
  chatId: number;
  title: string;
  username: string | null;
  avatarId: string | null;
  isSaved: boolean;
  isDeleted: boolean;
}

export interface SearchPerson {
  id: number;
  title: string;
  username: string | null;
  avatarId: string | null;
}

export interface SearchMessage extends Omit<SearchChat, 'username'> {
  id: number;
  content: string;
  createdAt: Date;
}

const profileName = Prisma.sql`trim(coalesce(p.firstname, '') || ' ' || coalesce(p.lastname, ''))`;
const chatTitle = Prisma.sql`
  CASE WHEN c."savedOwnerId" IS NOT NULL THEN 'Saved Messages'
       WHEN c."isGroup" THEN coalesce(c.name, 'Group')
       WHEN u."deletedAt" IS NOT NULL THEN 'Deleted Account'
       ELSE coalesce(nullif(${profileName}, ''), u.username, 'User')
  END
`;
const chatAvatar = Prisma.sql`CASE WHEN c."isGroup" THEN c."avatarId" ELSE p."avatarId" END`;
const chatPeer = (userId: number) => Prisma.sql`
  LEFT JOIN "ChatParticipant" peer ON peer."chatId" = c.id
    AND NOT c."isGroup" AND c."savedOwnerId" IS NULL AND peer."userId" <> ${userId}
  LEFT JOIN "User" u ON u.id = peer."userId"
  LEFT JOIN "Profile" p ON p."userId" = u.id
`;

@Injectable()
export class SidebarSearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(userId: number, query: SearchMessagesDto) {
    if (query.q.includes('\0')) throw new BadRequestException('Invalid search text.');
    const normalized = query.q.replace(/^@/, '').replace(/[_\s\u200c-]+/gu, ' ').trim();
    const term = Prisma.sql`sidebar_search_text(${normalized})`;
    const literal = normalized.replace(/[\\%_]/g, '\\$&');
    const pattern = Prisma.sql`sidebar_search_text(${'%' + literal + '%'})`;
    const matches = (value: Prisma.Sql) =>
      Prisma.sql`(${value} LIKE ${pattern} OR ${value} %> ${term})`;
    const score = (value: Prisma.Sql) => Prisma.sql`
      CASE WHEN ${value} = ${term} THEN 3
           WHEN ${value} LIKE ${pattern} THEN 1 + word_similarity(${term}, ${value})
           ELSE word_similarity(${term}, ${value})
      END
    `;
    const content = Prisma.sql`sidebar_search_text(m.content)`;
    const username = Prisma.sql`sidebar_search_text(u.username)`;
    const name = Prisma.sql`sidebar_search_text(${profileName})`;
    const title = Prisma.sql`sidebar_search_text(${chatTitle})`;
    const anchor = (normalized.match(/[\p{L}\p{N}]{3,}/gu) ?? [])
      .sort((a, b) => b.length - a.length)[0] ?? normalized;

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL statement_timeout = '2000ms'`;
        await tx.$executeRaw`SET LOCAL pg_trgm.word_similarity_threshold = 0.48`;
        const [directory] = query.beforeId
          ? [{ chats: [], people: [] }]
          : await tx.$queryRaw<{ chats: SearchChat[]; people: SearchPerson[] }[]>`
            WITH my_chats AS MATERIALIZED (
              SELECT "chatId" FROM "ChatParticipant"
              WHERE "userId" = ${userId} AND NOT hidden
            ), matching_chats AS (
              SELECT c.id AS "chatId", ${chatTitle} AS title,
                u.username, ${chatAvatar} AS "avatarId",
                (c."savedOwnerId" IS NOT NULL) AS "isSaved",
                (u."deletedAt" IS NOT NULL) AS "isDeleted",
                greatest(${score(title)}, ${score(username)}) AS rank
              FROM my_chats mine JOIN "Chat" c ON c.id = mine."chatId"
              ${chatPeer(userId)}
              WHERE ${matches(title)} OR ${matches(username)}
              ORDER BY rank DESC, c.id DESC
              LIMIT 20
            ), candidates AS (
              SELECT u.id, ${score(username)} AS rank
              FROM "User" u
              WHERE u."deletedAt" IS NULL AND u."disabledAt" IS NULL
                AND ${matches(username)}
              UNION ALL
              SELECT p."userId", ${score(name)}
              FROM "Profile" p
              WHERE ${matches(name)}
            ), matching_people AS (
              SELECT u.id, coalesce(nullif(${profileName}, ''), u.username, 'User') AS title,
                u.username, p."avatarId", ranked.rank
              FROM (SELECT id, max(rank) AS rank FROM candidates GROUP BY id) ranked
              JOIN "User" u ON u.id = ranked.id
              LEFT JOIN "Profile" p ON p."userId" = u.id
              WHERE u.id <> ${userId} AND u."deletedAt" IS NULL AND u."disabledAt" IS NULL
                AND NOT EXISTS (
                  SELECT 1 FROM "UserBlock" b
                  WHERE (b."blockerId" = ${userId} AND b."blockedId" = u.id)
                     OR (b."blockedId" = ${userId} AND b."blockerId" = u.id)
                )
                AND NOT EXISTS (
                  SELECT 1 FROM my_chats mine
                  JOIN "Chat" c ON c.id = mine."chatId" AND NOT c."isGroup"
                  JOIN "ChatParticipant" peer ON peer."chatId" = c.id AND peer."userId" = u.id
                )
              ORDER BY ranked.rank DESC, u.id
              LIMIT 5
            )
            SELECT
              coalesce((SELECT json_agg(to_jsonb(ch) - 'rank' ORDER BY ch.rank DESC, ch."chatId" DESC)
                        FROM matching_chats ch), '[]'::json) AS chats,
              coalesce((SELECT json_agg(to_jsonb(person) - 'rank' ORDER BY person.rank DESC, person.id)
                        FROM matching_people person), '[]'::json) AS people
          `;
        const rows = await tx.$queryRaw<SearchMessage[]>`
          WITH hits AS MATERIALIZED (
            SELECT m.id, m."chatId", m."createdAt",
              substring(m.content FROM greatest(1, coalesce(
                nullif(strpos(${content}, ${term}), 0),
                nullif(strpos(${content}, sidebar_search_text(${anchor})), 0)
              ) - 60) FOR 280) AS content
            FROM "Message" m
            JOIN "ChatParticipant" mine ON mine."chatId" = m."chatId"
              AND mine."userId" = ${userId} AND NOT mine.hidden
            WHERE m.kind = 'TEXT'
              AND ${visibleMessageSql(Prisma.sql`m.id`, userId)}
              AND ${matches(content)}
              ${query.beforeId ? Prisma.sql`AND m.id < ${query.beforeId}` : Prisma.empty}
            ORDER BY m.id DESC
            LIMIT ${pageSize + 1}
          )
          SELECT hits.*, ${chatTitle} AS title, ${chatAvatar} AS "avatarId",
            (c."savedOwnerId" IS NOT NULL) AS "isSaved",
            (u."deletedAt" IS NOT NULL) AS "isDeleted"
          FROM hits JOIN "Chat" c ON c.id = hits."chatId"
          ${chatPeer(userId)}
          ORDER BY hits.id DESC
        `;
        const messages = rows.slice(0, pageSize);
        return {
          statusCode: 200,
          message: 'Search results loaded',
          data: {
            ...directory,
            messages,
            nextCursor: rows.length > pageSize ? messages[pageSize - 1].id : null,
          },
        };
      }, { timeout: 5000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2010' && error.meta?.code === '57014') {
        throw new ServiceUnavailableException('Search timed out. Try a more specific query.');
      }
      throw error;
    }
  }
}
