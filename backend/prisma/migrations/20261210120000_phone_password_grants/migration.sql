CREATE TABLE "PhonePasswordGrant" (
  "id" UUID NOT NULL PRIMARY KEY,
  "tokenHash" TEXT NOT NULL,
  "phoneNumber" TEXT NOT NULL,
  "accountId" INTEGER,
  "accountVersion" INTEGER,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "PhonePasswordGrant_expiresAt_idx" ON "PhonePasswordGrant"("expiresAt");
