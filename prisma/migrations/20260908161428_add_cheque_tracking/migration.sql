-- AlterTable
ALTER TABLE "InvoicePayment" ADD COLUMN "bounceReason" TEXT;
ALTER TABLE "InvoicePayment" ADD COLUMN "bouncedAt" DATETIME;
ALTER TABLE "InvoicePayment" ADD COLUMN "chequeDate" DATETIME;
ALTER TABLE "InvoicePayment" ADD COLUMN "chequeNumber" TEXT;
ALTER TABLE "InvoicePayment" ADD COLUMN "clearedAt" DATETIME;
ALTER TABLE "InvoicePayment" ADD COLUMN "status" TEXT;
