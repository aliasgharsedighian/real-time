ALTER TABLE "ChatParticipant"
  ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "MessageVisibility" (
  "messageId" INTEGER NOT NULL REFERENCES "Message"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" INTEGER NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("messageId", "userId")
);
CREATE INDEX "MessageVisibility_userId_idx" ON "MessageVisibility"("userId");

CREATE FUNCTION unhide_chat_on_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "ChatParticipant" SET "hidden" = false
  WHERE "chatId" = NEW."chatId" AND "hidden";
  RETURN NEW;
END;
$$;

CREATE TRIGGER unhide_chat_on_message
AFTER INSERT ON "Message"
FOR EACH ROW EXECUTE FUNCTION unhide_chat_on_message();
