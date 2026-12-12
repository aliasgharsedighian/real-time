ALTER TABLE "ChatAnimation"
  ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "catalogName" TEXT;

CREATE INDEX "ChatAnimation_published_createdAt_idx"
  ON "ChatAnimation"("published", "createdAt");
