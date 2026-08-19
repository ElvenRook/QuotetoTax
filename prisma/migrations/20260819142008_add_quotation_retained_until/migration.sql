-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN "retainedUntil" DATETIME;

-- Backfill existing rows: rejected quotations keep client data for 12 months
-- from rejection (re-quote / dispute window), then the operator purge
-- (`npm run db:purge-retired`) anonymises them. Prisma stores DateTime as
-- Unix-epoch milliseconds (INTEGER), so the stored value must be produced in
-- that same form for Prisma to read it back.
UPDATE "Quotation"
SET "retainedUntil" = CAST(strftime('%s', datetime("rejectedAt" / 1000, 'unixepoch', '+1 years')) AS INTEGER) * 1000
WHERE "status" = 'REJECTED' AND "retainedUntil" IS NULL AND "rejectedAt" IS NOT NULL;
