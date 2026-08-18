-- DropIndex
DROP INDEX "Business_ownerId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Business_ownerId_key" ON "Business"("ownerId");
