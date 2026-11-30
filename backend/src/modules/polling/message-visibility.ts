import { Prisma } from '@prisma/client';

export const visibleMessages = (userId: number) => ({
  hiddenFor: { none: { userId } },
});

export const visibleMessageSql = (id: Prisma.Sql, userId: number) => Prisma.sql`
  NOT EXISTS (
    SELECT 1 FROM "MessageVisibility" hidden
    WHERE hidden."messageId" = ${id} AND hidden."userId" = ${userId}
  )
`;

export function redactReply<T>(message: T): T {
  return { ...message, replyToId: null, replyToPhotoId: null, replyTo: null };
}

export async function redactHiddenReferences<
  T extends { replyToId: number | null; savedFromId: number | null },
>(db: Prisma.TransactionClient, messages: T[], userId: number): Promise<T[]> {
  const ids = new Set<number>();
  for (const { replyToId, savedFromId } of messages) {
    if (replyToId != null) ids.add(replyToId);
    if (savedFromId != null) ids.add(savedFromId);
  }
  if (ids.size === 0) return messages;
  const hidden = new Set(
    (
      await db.messageVisibility.findMany({
        where: { userId, messageId: { in: [...ids] } },
        select: { messageId: true },
      })
    ).map(({ messageId }) => messageId),
  );
  return messages.map((message) => {
    const result =
      message.replyToId != null && hidden.has(message.replyToId)
        ? redactReply(message)
        : message;
    return message.savedFromId != null && hidden.has(message.savedFromId)
      ? { ...result, savedFromId: null, savedFrom: null }
      : result;
  });
}
