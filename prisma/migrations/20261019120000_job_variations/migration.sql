-- CreateEnum
CREATE TYPE "VariationStatus" AS ENUM ('DRAFT', 'SENT', 'APPROVED', 'DECLINED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JobActivityType" ADD VALUE 'VARIATION_CREATED';
ALTER TYPE "JobActivityType" ADD VALUE 'VARIATION_SENT';
ALTER TYPE "JobActivityType" ADD VALUE 'VARIATION_APPROVED';
ALTER TYPE "JobActivityType" ADD VALUE 'VARIATION_DECLINED';

-- AlterEnum
ALTER TYPE "ShareDocumentType" ADD VALUE 'VARIATION';

-- AlterTable
ALTER TABLE "ShareLink" ADD COLUMN     "variationId" TEXT;

-- CreateTable
CREATE TABLE "JobVariation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "jobId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "LineItemCategory" NOT NULL DEFAULT 'OTHER',
    "amountPence" BIGINT NOT NULL,
    "status" "VariationStatus" NOT NULL DEFAULT 'DRAFT',
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "acceptedByName" TEXT,
    "acceptedByIp" TEXT,
    "acceptedByUa" TEXT,
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "quotationLineItemId" TEXT,
    "revisionNumber" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobVariation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobVariation_quotationLineItemId_key" ON "JobVariation"("quotationLineItemId");

-- CreateIndex
CREATE INDEX "JobVariation_businessId_status_idx" ON "JobVariation"("businessId", "status");

-- CreateIndex
CREATE INDEX "JobVariation_jobId_createdAt_idx" ON "JobVariation"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "JobVariation_organizationId_idx" ON "JobVariation"("organizationId");

-- CreateIndex
CREATE INDEX "ShareLink_variationId_idx" ON "ShareLink"("variationId");

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "JobVariation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobVariation" ADD CONSTRAINT "JobVariation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobVariation" ADD CONSTRAINT "JobVariation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobVariation" ADD CONSTRAINT "JobVariation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobVariation" ADD CONSTRAINT "JobVariation_quotationLineItemId_fkey" FOREIGN KEY ("quotationLineItemId") REFERENCES "QuotationLineItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobVariation" ADD CONSTRAINT "JobVariation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

