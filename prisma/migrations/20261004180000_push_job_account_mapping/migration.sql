-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "xeroAccountMappingJson" TEXT;

-- CreateTable
CREATE TABLE "PushJob" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'xero',
    "scope" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "quarter" INTEGER,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "processedItems" INTEGER NOT NULL DEFAULT 0,
    "pushedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "errorsJson" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "PushJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PushJob_businessId_status_idx" ON "PushJob"("businessId", "status");

-- CreateIndex
CREATE INDEX "PushJob_businessId_createdAt_idx" ON "PushJob"("businessId", "createdAt");

-- AddForeignKey
ALTER TABLE "PushJob" ADD CONSTRAINT "PushJob_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
