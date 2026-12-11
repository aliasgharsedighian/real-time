CREATE TYPE "ChatAnimationKind" AS ENUM ('STICKER', 'GIF');

CREATE TABLE "ChatAnimation" (
    "id" UUID NOT NULL,
    "ownerId" INTEGER,
    "kind" "ChatAnimationKind" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatAnimation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ChatAnimation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "SavedChatAnimation" (
    "userId" INTEGER NOT NULL,
    "animationId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedChatAnimation_pkey" PRIMARY KEY ("userId", "animationId"),
    CONSTRAINT "SavedChatAnimation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SavedChatAnimation_animationId_fkey" FOREIGN KEY ("animationId") REFERENCES "ChatAnimation"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "Message" ADD COLUMN "customAnimationId" UUID;
ALTER TABLE "Message" ADD CONSTRAINT "Message_customAnimationId_fkey"
    FOREIGN KEY ("customAnimationId") REFERENCES "ChatAnimation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Message_customAnimationId_idx" ON "Message"("customAnimationId");
CREATE INDEX "ChatAnimation_ownerId_idx" ON "ChatAnimation"("ownerId");
CREATE INDEX "ChatAnimation_createdAt_idx" ON "ChatAnimation"("createdAt");
CREATE INDEX "SavedChatAnimation_animationId_idx" ON "SavedChatAnimation"("animationId");
