-- CreateEnum
CREATE TYPE "XeroSyncStatus" AS ENUM ('PENDING', 'SYNCED', 'ERROR');

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "xeroPushEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "XeroSyncLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "status" "XeroSyncStatus" NOT NULL DEFAULT 'PENDING',
    "remoteId" TEXT,
    "lastError" TEXT,
    "lastPushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XeroSyncLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "XeroSyncLink_businessId_status_idx" ON "XeroSyncLink"("businessId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "XeroSyncLink_businessId_entity_localId_key" ON "XeroSyncLink"("businessId", "entity", "localId");

-- AddForeignKey
ALTER TABLE "XeroSyncLink" ADD CONSTRAINT "XeroSyncLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

