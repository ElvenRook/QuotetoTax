-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Business" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logoData" BLOB,
    "logoMimeType" TEXT,
    "logoSizeBytes" INTEGER,
    "contactName" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "county" TEXT,
    "postcode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "registrationNo" TEXT,
    "vatNumber" TEXT,
    "quoteSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Business" ("addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "deletedAt", "email", "id", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "phone", "postcode", "registrationNo", "slug", "updatedAt", "vatNumber", "website") SELECT "addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "deletedAt", "email", "id", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "phone", "postcode", "registrationNo", "slug", "updatedAt", "vatNumber", "website" FROM "Business";
DROP TABLE "Business";
ALTER TABLE "new_Business" RENAME TO "Business";
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
