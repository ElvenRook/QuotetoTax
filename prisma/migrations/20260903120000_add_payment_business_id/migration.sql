-- AlterTable: Add businessId to InvoicePayment (nullable for backfill)
ALTER TABLE "InvoicePayment" ADD COLUMN "businessId" TEXT;

-- Backfill: populate businessId from the parent Invoice
UPDATE "InvoicePayment" SET "businessId" = (
  SELECT "i"."businessId" FROM "Invoice" "i" WHERE "i"."id" = "InvoicePayment"."invoiceId"
);

-- CreateIndex
CREATE INDEX "InvoicePayment_businessId_idx" ON "InvoicePayment"("businessId");
