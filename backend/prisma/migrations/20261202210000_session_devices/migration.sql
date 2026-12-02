ALTER TABLE "AuthSession"
    ADD COLUMN "deviceName" VARCHAR(100),
    ADD COLUMN "lastActiveAt" TIMESTAMP(3);

ALTER TABLE "PushSubscription" ADD COLUMN "sessionId" UUID;
CREATE INDEX "PushSubscription_sessionId_idx" ON "PushSubscription"("sessionId");
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
