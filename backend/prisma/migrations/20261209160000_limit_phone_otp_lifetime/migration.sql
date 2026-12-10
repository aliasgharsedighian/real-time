BEGIN;

UPDATE "PhoneLoginOtp"
SET "expiresAt" = "createdAt" + INTERVAL '3 minutes'
WHERE "expiresAt" > "createdAt" + INTERVAL '3 minutes';

DELETE FROM "PhoneLoginOtp" WHERE "expiresAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC';
DELETE FROM "OTP" WHERE "expiresAt" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC';

COMMIT;
