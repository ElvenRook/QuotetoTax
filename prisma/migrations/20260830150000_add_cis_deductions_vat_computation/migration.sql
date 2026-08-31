-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "cisDeductionRate" INTEGER NOT NULL DEFAULT 2000;

-- CreateTable
CREATE TABLE "CisDeduction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "rate" INTEGER NOT NULL,
    "deductionDate" DATETIME NOT NULL,
    "notes" TEXT,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CisDeduction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CisDeduction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VatComputation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "totalSalesPence" BIGINT NOT NULL DEFAULT 0,
    "totalPurchasesPence" BIGINT NOT NULL DEFAULT 0,
    "vatDuePence" BIGINT NOT NULL DEFAULT 0,
    "vatReclaimedPence" BIGINT NOT NULL DEFAULT 0,
    "netVatDuePence" BIGINT NOT NULL DEFAULT 0,
    "salesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "purchasesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VatComputation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VatTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "computationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "vatAmountPence" BIGINT NOT NULL,
    "vatRateBp" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    CONSTRAINT "VatTransaction_computationId_fkey" FOREIGN KEY ("computationId") REFERENCES "VatComputation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VatTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CisDeduction_businessId_idx" ON "CisDeduction"("businessId");

-- CreateIndex
CREATE INDEX "CisDeduction_invoiceId_idx" ON "CisDeduction"("invoiceId");

-- CreateIndex
CREATE INDEX "CisDeduction_businessId_recordedAt_idx" ON "CisDeduction"("businessId", "recordedAt");

-- CreateIndex
CREATE INDEX "VatComputation_businessId_idx" ON "VatComputation"("businessId");

-- CreateIndex
CREATE INDEX "VatComputation_businessId_periodStart_periodEnd_idx" ON "VatComputation"("businessId", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "VatTransaction_computationId_idx" ON "VatTransaction"("computationId");

-- CreateIndex
CREATE INDEX "VatTransaction_invoiceId_idx" ON "VatTransaction"("invoiceId");
