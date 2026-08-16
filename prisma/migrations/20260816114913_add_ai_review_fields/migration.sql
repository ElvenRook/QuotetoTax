-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "aiReviewedAt" DATETIME;
ALTER TABLE "Invoice" ADD COLUMN "aiReviewedBy" TEXT;

-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN "aiReviewedAt" DATETIME;
ALTER TABLE "Quotation" ADD COLUMN "aiReviewedBy" TEXT;
