-- AlterTable
ALTER TABLE "BankTransaction" ADD COLUMN     "balanceAfterPence" BIGINT;

-- AlterTable
ALTER TABLE "InvoicePayment" ADD COLUMN     "bankTransactionId" TEXT;

-- CreateTable
CREATE TABLE "AccountCredit" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "appliedPence" BIGINT NOT NULL DEFAULT 0,
    "bankTransactionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "AccountCredit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountCredit_bankTransactionId_key" ON "AccountCredit"("bankTransactionId");

-- CreateIndex
CREATE INDEX "AccountCredit_businessId_status_idx" ON "AccountCredit"("businessId", "status");

-- CreateIndex
CREATE INDEX "AccountCredit_organizationId_idx" ON "AccountCredit"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoicePayment_bankTransactionId_key" ON "InvoicePayment"("bankTransactionId");

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCredit" ADD CONSTRAINT "AccountCredit_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCredit" ADD CONSTRAINT "AccountCredit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCredit" ADD CONSTRAINT "AccountCredit_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

