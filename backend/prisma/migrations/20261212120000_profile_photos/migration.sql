BEGIN;

ALTER TABLE "UploadFile" ADD COLUMN "profilePhotoId" INTEGER;

UPDATE "UploadFile" AS file
SET "profilePhotoId" = profile.id
FROM "Profile" AS profile
WHERE file.id = profile."avatarId" AND file."ownerId" = profile."userId";

ALTER TABLE "UploadFile" ADD CONSTRAINT "UploadFile_profilePhotoId_fkey"
FOREIGN KEY ("profilePhotoId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "UploadFile_profilePhotoId_expiredAt_createdAt_id_idx"
ON "UploadFile"("profilePhotoId", "expiredAt", "createdAt", "id");

COMMIT;
