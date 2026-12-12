import { BadRequestException } from '@nestjs/common';
import type { ChatAnimationKind, Prisma } from '@prisma/client';

const defaultStickers = new Set([
  'mac-sticker-1', 'mac-sticker-2', 'mac-sticker-3', 'mac-sticker-4', 'mac-sticker-5',
]);

export function animationLabel(kind: ChatAnimationKind) {
  return kind === 'STICKER' ? 'Sticker' : 'GIF';
}

export async function lockAnimation(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ChatAnimation" WHERE id = ${id}::uuid FOR KEY SHARE
  `;
  return rows.length > 0;
}

export async function resolveAnimation(
  tx: Prisma.TransactionClient,
  id: string,
  userId: number,
) {
  if (defaultStickers.has(id)) return { content: 'Sticker', animationId: id };
  if (id === 'sample-gif') return { content: 'GIF', animationId: id };
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new BadRequestException('Unknown chat animation.');

  const asset = await tx.chatAnimation.findFirst({
    where: { id, OR: [{ published: true }, { ownerId: userId }, { savedBy: { some: { userId } } }] },
    select: { id: true, kind: true },
  });
  if (!asset || !(await lockAnimation(tx, asset.id)))
    throw new BadRequestException('Unknown chat animation.');
  return { content: animationLabel(asset.kind), customAnimationId: asset.id };
}
