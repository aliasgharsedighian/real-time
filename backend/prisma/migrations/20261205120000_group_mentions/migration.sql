CREATE TABLE "MessageMention" (
    "messageId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "unread" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "MessageMention_pkey" PRIMARY KEY ("messageId", "token"),
    CONSTRAINT "MessageMention_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MessageMention_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MessageMention_userId_unread_idx" ON "MessageMention"("userId", "unread");
