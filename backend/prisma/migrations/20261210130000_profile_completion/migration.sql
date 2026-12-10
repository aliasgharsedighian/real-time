BEGIN;

ALTER TABLE "Profile" ADD COLUMN "birthDate" DATE, ADD COLUMN "bio" TEXT;
UPDATE "User" SET "username" = lower("username") WHERE "username" <> lower("username");
ALTER TABLE "User" ADD CONSTRAINT "User_username_lowercase" CHECK ("username" = lower("username"));

COMMIT;
