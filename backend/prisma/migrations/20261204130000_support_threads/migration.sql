CREATE TYPE "SupportTopic" AS ENUM ('SITE_ISSUE', 'BUG', 'SUGGESTION', 'FEEDBACK', 'USER_REPORT');

ALTER TABLE "SupportTicket" ADD COLUMN "topic" "SupportTopic";
ALTER TABLE "SupportTicket" ADD COLUMN "inReview" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "SupportTicketMessage" (
  "id" SERIAL PRIMARY KEY,
  "ticketId" INTEGER NOT NULL REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "description" TEXT NOT NULL,
  "fromStaff" BOOLEAN NOT NULL DEFAULT false,
  "initial" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SupportTicketMessage_ticketId_id_idx" ON "SupportTicketMessage"("ticketId", "id");

CREATE TABLE "SupportTicketImage" (
  "messageId" INTEGER PRIMARY KEY REFERENCES "SupportTicketMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "content" BYTEA NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL
);
