-- QuickBooks Online push sync (one-way QM → QBO): link table + feature flag.
-- Mirrors 20261004160000_xero_sync_link.

-- CreateEnum
CREATE TYPE "QboSyncStatus" AS ENUM ('PENDING', 'SYNCED', 'ERROR');

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "qboAccountMappingJson" TEXT,
ADD COLUMN     "qboPushEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "QboSyncLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "status" "QboSyncStatus" NOT NULL DEFAULT 'PENDING',
    "remoteId" TEXT,
    "lastError" TEXT,
    "lastPushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QboSyncLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QboSyncLink_businessId_status_idx" ON "QboSyncLink"("businessId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "QboSyncLink_businessId_entity_localId_key" ON "QboSyncLink"("businessId", "entity", "localId");

-- AddForeignKey
ALTER TABLE "QboSyncLink" ADD CONSTRAINT "QboSyncLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
