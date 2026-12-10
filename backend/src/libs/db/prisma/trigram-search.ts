import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

export const profileSearchName = Prisma.sql`trim(coalesce(p.firstname, '') || ' ' || coalesce(p.lastname, ''))`;

export function containsPattern(value: string) {
  return '%' + value.replace(/[\\%_]/g, '\\$&') + '%';
}

export function trigramSearch(query: string) {
  if (query.includes('\0')) throw new BadRequestException('Invalid search text.');
  const normalized = query.replace(/^@/, '').replace(/[_\s\u200c-]+/gu, ' ').trim();
  const term = Prisma.sql`sidebar_search_text(${normalized})`;
  const pattern = Prisma.sql`sidebar_search_text(${containsPattern(normalized)})`;
  const matches = (value: Prisma.Sql) =>
    Prisma.sql`(${value} LIKE ${pattern} OR ${value} %> ${term})`;
  const score = (value: Prisma.Sql) => Prisma.sql`
    CASE WHEN ${value} = ${term} THEN 3
         WHEN ${value} LIKE ${pattern} THEN 1 + word_similarity(${term}, ${value})
         ELSE word_similarity(${term}, ${value})
    END
  `;
  return { normalized, term, matches, score };
}

export async function withTrigramSearch<T>(
  prisma: PrismaService,
  search: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL statement_timeout = '2000ms'`;
      await tx.$executeRaw`SET LOCAL pg_trgm.word_similarity_threshold = 0.48`;
      return search(tx);
    }, { timeout: 5000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2010' && error.meta?.code === '57014') {
      throw new ServiceUnavailableException('Search timed out. Try a more specific query.');
    }
    throw error;
  }
}
