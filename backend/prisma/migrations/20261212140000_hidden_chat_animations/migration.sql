CREATE TABLE "HiddenChatAnimation" (
  "userId" INTEGER NOT NULL,
  "animationId" UUID NOT NULL,
  CONSTRAINT "HiddenChatAnimation_pkey" PRIMARY KEY ("userId", "animationId"),
  CONSTRAINT "HiddenChatAnimation_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "HiddenChatAnimation_animationId_fkey" FOREIGN KEY ("animationId")
    REFERENCES "ChatAnimation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "HiddenChatAnimation_animationId_idx" ON "HiddenChatAnimation"("animationId");
