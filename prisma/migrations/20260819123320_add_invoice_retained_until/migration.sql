-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "retainedUntil" DATETIME;

-- Backfill existing rows: HMRC retention runs 6 years from the issue date
-- (tax point); drafts that were never issued retain from creation instead.
-- Prisma stores DateTime as Unix-epoch milliseconds (INTEGER), so the stored
-- value must be produced in that same form for Prisma to read it back.
UPDATE "Invoice"
SET "retainedUntil" = CAST(strftime('%s', datetime(COALESCE("issuedAt", "createdAt") / 1000, 'unixepoch', '+6 years')) AS INTEGER) * 1000
WHERE "retainedUntil" IS NULL;
