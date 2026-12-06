ALTER TABLE "UploadFile" ADD COLUMN "expiredAt" TIMESTAMP(3);
CREATE INDEX "UploadFile_expiredAt_createdAt_id_idx" ON "UploadFile"("expiredAt", "createdAt", "id");
