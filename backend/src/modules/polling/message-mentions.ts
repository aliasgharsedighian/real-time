import type { Prisma } from '@prisma/client';

type Mention = { token: string; userId: number };

export async function resolveGroupMentions(
  tx: Prisma.TransactionClient,
  chatId: number,
  senderId: number,
  content: string,
  existing: Mention[] = [],
) {
  // Match standalone handles and skip email addresses.
  const tokens = new Set(
    Array.from(
      content.matchAll(/(?<![\p{L}\p{M}\p{N}_@])@[a-zA-Z0-9_]{3,32}(?![\p{L}\p{M}\p{N}_@-])/gu),
      ([token]) => token,
    ),
  );
  const saved = new Map(existing.map((mention) => [mention.token, mention]));
  const unresolved = [...tokens].filter((token) => !saved.has(token));
  if (!unresolved.length)
    return existing.filter(({ token }) => tokens.has(token));

  const participants = await tx.chatParticipant.findMany({
    where: {
      chatId,
      chat: { isGroup: true },
      userId: { not: senderId },
      user: {
        deletedAt: null, disabledAt: null,
        username: { in: unresolved.map((token) => token.slice(1).toLowerCase()) },
      },
    },
    select: { userId: true, user: { select: { username: true } } },
  });
  const available = new Map<string, number>();
  for (const { userId, user } of participants) {
    if (user.username) available.set('@' + user.username, userId);
  }
  return [...tokens].flatMap((token) => {
    const previous = saved.get(token);
    if (previous) return [previous];
    const userId = available.get(token.toLowerCase());
    return userId === undefined ? [] : [{ token, userId }];
  });
}
