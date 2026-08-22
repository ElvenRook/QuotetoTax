-- Dedupe exact-duplicate field names (keep the oldest row); the import's
-- find-or-create could race and create twins before this constraint existed.
DELETE FROM "ClientCustomField"
WHERE id NOT IN (
  SELECT MIN(id) FROM "ClientCustomField" GROUP BY "businessId", "name"
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientCustomField_businessId_name_key" ON "ClientCustomField"("businessId", "name");