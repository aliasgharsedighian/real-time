import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function audit(
  db: Prisma.TransactionClient,
  staffId: number,
  action: string,
  target: string,
  detail: Prisma.InputJsonObject = {},
) {
  return db.adminAudit.create({ data: { staffId, action, target, detail } });
}

export function recordError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002')
      throw new ConflictException(
        'A record with the same identifier already exists',
      );
    if (error.code === 'P2025' || error.code === 'P2003')
      throw new NotFoundException('Related record unavailable');
  }
  throw error;
}

export function pageWindow({
  page = 1,
  limit = 25,
}: {
  page?: number;
  limit?: number;
}) {
  return { skip: (page - 1) * limit, take: limit };
}

export const literalSearch = (value: string) =>
  value.replace(/[\\%_]/g, '\\$&');
