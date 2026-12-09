CREATE TYPE "ChannelVisibility" AS ENUM ('PRIVATE', 'PUBLIC');
ALTER TYPE "ChatMemberRole" ADD VALUE 'ADMIN';

ALTER TABLE "Chat"
    ADD COLUMN "channelVisibility" "ChannelVisibility",
    ADD COLUMN "description" VARCHAR(500),
    ADD COLUMN "inviteCode" UUID;

CREATE UNIQUE INDEX "Chat_inviteCode_key" ON "Chat"("inviteCode");

ALTER TABLE "Chat" ADD CONSTRAINT "Chat_channel_consistency" CHECK (
    ("channelVisibility" IS NULL AND "inviteCode" IS NULL AND "description" IS NULL)
    OR (
        "channelVisibility" IS NOT NULL AND "isGroup" AND "savedOwnerId" IS NULL
        AND ("channelVisibility" = 'PUBLIC' OR "inviteCode" IS NULL)
    )
);
