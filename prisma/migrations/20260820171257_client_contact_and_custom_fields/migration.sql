-- AlterTable
ALTER TABLE "Client" ADD COLUMN "customValues" JSONB;
ALTER TABLE "Client" ADD COLUMN "mobile" TEXT;
ALTER TABLE "Client" ADD COLUMN "vatNumber" TEXT;
ALTER TABLE "Client" ADD COLUMN "website" TEXT;

-- CreateTable
CREATE TABLE "ClientCustomField" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'TEXT',
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClientCustomField_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ClientCustomField_businessId_idx" ON "ClientCustomField"("businessId");
