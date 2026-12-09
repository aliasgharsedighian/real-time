CREATE TABLE "ChatPin" (
    "participantId" INTEGER NOT NULL,
    "pinnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatPin_pkey" PRIMARY KEY ("participantId"),
    CONSTRAINT "ChatPin_participantId_fkey" FOREIGN KEY ("participantId")
        REFERENCES "ChatParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
