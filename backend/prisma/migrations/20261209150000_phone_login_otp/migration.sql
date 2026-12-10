BEGIN;

UPDATE "User"
SET "phoneNumber" = CASE
  WHEN "phoneNumber" ~ '^09[0-9]{9}$' THEN '+98' || substring("phoneNumber" FROM 2)
  WHEN "phoneNumber" ~ '^00[1-9][0-9]{7,14}$' THEN '+' || substring("phoneNumber" FROM 3)
END
WHERE "phoneNumber" ~ '^(09[0-9]{9}|00[1-9][0-9]{7,14})$';

ALTER TABLE "User"
  ADD COLUMN "phoneLoginVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "User_phoneNumber_canonical" CHECK ("phoneNumber" ~ '^\+[1-9][0-9]{7,14}$');

CREATE TABLE "PhoneLoginOtp" (
  "phoneNumber" TEXT NOT NULL PRIMARY KEY,
  "id" UUID NOT NULL UNIQUE,
  "accountId" INTEGER,
  "accountVersion" INTEGER,
  "sealedCode" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL,
  "lastRequestedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "PhoneLoginOtp_expiresAt_idx" ON "PhoneLoginOtp"("expiresAt");

COMMIT;
