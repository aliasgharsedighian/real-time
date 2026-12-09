ALTER TABLE "Message"
  ADD COLUMN "channelPostId" INTEGER,
  ADD COLUMN "channelViewCount" INTEGER;

ALTER TABLE "Message" ADD CONSTRAINT "Message_channelPostId_fkey"
  FOREIGN KEY ("channelPostId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Message_channelPostId_idx" ON "Message"("channelPostId");

CREATE TABLE "ChannelPostView" (
  "postId" INTEGER NOT NULL REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ChannelPostView_pkey" PRIMARY KEY ("postId", "userId")
);
CREATE INDEX "ChannelPostView_userId_idx" ON "ChannelPostView"("userId");

UPDATE "Message" AS post
SET "channelViewCount" = 0
FROM "Chat" AS chat
WHERE chat.id = post."chatId" AND chat."channelVisibility" IS NOT NULL AND post.kind = 'TEXT';

-- Saved Messages preserve a concrete source ID. Other historic forwards only
-- store the author and cannot safely be matched to a particular post.
WITH RECURSIVE known_copies AS (
  SELECT source.id AS post_id, source.id AS message_id
  FROM "Message" source
  WHERE source."channelViewCount" IS NOT NULL
  UNION ALL
  SELECT known.post_id, copy.id
  FROM known_copies known
  JOIN "Message" copy ON copy."savedFromId" = known.message_id
  WHERE copy.id > known.message_id AND copy."channelViewCount" IS NULL
)
UPDATE "Message" AS copy
SET "channelPostId" = known.post_id
FROM known_copies known
WHERE copy.id = known.message_id AND known.message_id <> known.post_id;
