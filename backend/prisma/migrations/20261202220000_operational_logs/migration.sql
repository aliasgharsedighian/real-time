CREATE TABLE "OperationalLog" (
    "id" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "instanceId" UUID NOT NULL,
    "level" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "actorId" INTEGER,
    "details" JSONB NOT NULL,

    CONSTRAINT "OperationalLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OperationalLog_occurredAt_id_idx" ON "OperationalLog"("occurredAt", "id");
CREATE INDEX "OperationalLog_level_occurredAt_idx" ON "OperationalLog"("level", "occurredAt");
CREATE INDEX "OperationalLog_event_occurredAt_idx" ON "OperationalLog"("event", "occurredAt");
