-- AlterTable: Add paymentSeq to Business
ALTER TABLE "Business" ADD COLUMN "paymentSeq" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: Add paymentRef to InvoicePayment
ALTER TABLE "InvoicePayment" ADD COLUMN "paymentRef" TEXT;

-- CreateIndex
CREATE INDEX "InvoicePayment_paymentRef_idx" ON "InvoicePayment"("paymentRef");
