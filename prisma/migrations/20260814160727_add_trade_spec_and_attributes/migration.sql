-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN "specJson" TEXT;
ALTER TABLE "Quotation" ADD COLUMN "tradeType" TEXT;

-- AlterTable
ALTER TABLE "QuotationLineItem" ADD COLUMN "attributesJson" TEXT;
