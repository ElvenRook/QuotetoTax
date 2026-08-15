-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "aiWarningsJson" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_InvoiceLineItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT,
    "labourHours" REAL,
    "labourRatePencePerHour" BIGINT,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isManual" BOOLEAN NOT NULL DEFAULT true,
    "isAiSuggested" BOOLEAN NOT NULL DEFAULT false,
    "isConfirmed" BOOLEAN NOT NULL DEFAULT true,
    "subtotalPence" BIGINT,
    "totalPence" BIGINT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "InvoiceLineItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_InvoiceLineItem" ("createdAt", "description", "id", "invoiceId", "labourHours", "labourRatePencePerHour", "quantity", "sortOrder", "subtotalPence", "totalPence", "unit", "unitCostPence", "updatedAt", "vatRateBp") SELECT "createdAt", "description", "id", "invoiceId", "labourHours", "labourRatePencePerHour", "quantity", "sortOrder", "subtotalPence", "totalPence", "unit", "unitCostPence", "updatedAt", "vatRateBp" FROM "InvoiceLineItem";
DROP TABLE "InvoiceLineItem";
ALTER TABLE "new_InvoiceLineItem" RENAME TO "InvoiceLineItem";
CREATE INDEX "InvoiceLineItem_invoiceId_sortOrder_idx" ON "InvoiceLineItem"("invoiceId", "sortOrder");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
