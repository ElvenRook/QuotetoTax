-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN "businessCessationDate" DATETIME;
ALTER TABLE "BusinessSettings" ADD COLUMN "businessStartDate" DATETIME;
ALTER TABLE "BusinessSettings" ADD COLUMN "taxFormPreference" TEXT;

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN "arrivalLatitude" REAL;
ALTER TABLE "CalendarEvent" ADD COLUMN "arrivalLongitude" REAL;
ALTER TABLE "CalendarEvent" ADD COLUMN "departureLatitude" REAL;
ALTER TABLE "CalendarEvent" ADD COLUMN "departureLongitude" REAL;
ALTER TABLE "CalendarEvent" ADD COLUMN "enRouteStartedAt" DATETIME;
ALTER TABLE "CalendarEvent" ADD COLUMN "onSiteStartedAt" DATETIME;

-- CreateTable
CREATE TABLE "TimeTrackingSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "timerMode" TEXT NOT NULL DEFAULT 'per_job',
    "breakTracking" BOOLEAN NOT NULL DEFAULT false,
    "gpsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "gpsOnClockIn" BOOLEAN NOT NULL DEFAULT true,
    "gpsOnClockOut" BOOLEAN NOT NULL DEFAULT true,
    "gpsOnStatusChange" BOOLEAN NOT NULL DEFAULT true,
    "offlineEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultLabourRatePence" BIGINT,
    "gdprNoticeShown" BOOLEAN NOT NULL DEFAULT false,
    "gdprConsentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TimeTrackingSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "userId" TEXT NOT NULL,
    "calendarEventId" TEXT,
    "jobId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'LABOUR',
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "durationMinutes" INTEGER,
    "isManualEntry" BOOLEAN NOT NULL DEFAULT false,
    "startLatitude" REAL,
    "startLongitude" REAL,
    "startAccuracy" REAL,
    "endLatitude" REAL,
    "endLongitude" REAL,
    "endAccuracy" REAL,
    "source" TEXT NOT NULL DEFAULT 'TIMER',
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TimeEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TimeEntry_calendarEventId_fkey" FOREIGN KEY ("calendarEventId") REFERENCES "CalendarEvent" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GpsLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "timeEntryId" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "accuracy" REAL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GpsLog_timeEntryId_fkey" FOREIGN KEY ("timeEntryId") REFERENCES "TimeEntry" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_HmrcExpenseCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "isDisallowable" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_HmrcExpenseCategory" ("code", "createdAt", "id", "isDefault", "name") SELECT "code", "createdAt", "id", "isDefault", "name" FROM "HmrcExpenseCategory";
DROP TABLE "HmrcExpenseCategory";
ALTER TABLE "new_HmrcExpenseCategory" RENAME TO "HmrcExpenseCategory";
CREATE UNIQUE INDEX "HmrcExpenseCategory_name_key" ON "HmrcExpenseCategory"("name");
CREATE UNIQUE INDEX "HmrcExpenseCategory_code_key" ON "HmrcExpenseCategory"("code");
CREATE TABLE "new_PurchaseOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "poNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "supplierId" TEXT,
    "jobId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "deliveryAddress" TEXT,
    "requiredDate" DATETIME,
    "expectedDate" DATETIME,
    "subtotalPence" BIGINT NOT NULL DEFAULT 0,
    "vatBp" INTEGER NOT NULL DEFAULT 2000,
    "totalPence" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "approvedAt" DATETIME,
    "sentAt" DATETIME,
    "receivedAt" DATETIME,
    "billedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_PurchaseOrder" ("approvedAt", "billedAt", "businessId", "cancelledAt", "createdAt", "deliveryAddress", "expectedDate", "id", "jobId", "notes", "organizationId", "poNumber", "quotationId", "receivedAt", "requiredDate", "sentAt", "status", "subtotalPence", "supplierId", "totalPence", "updatedAt", "vatBp") SELECT "approvedAt", "billedAt", "businessId", "cancelledAt", "createdAt", "deliveryAddress", "expectedDate", "id", "jobId", "notes", "organizationId", "poNumber", "quotationId", "receivedAt", "requiredDate", "sentAt", "status", "subtotalPence", "supplierId", "totalPence", "updatedAt", "vatBp" FROM "PurchaseOrder";
DROP TABLE "PurchaseOrder";
ALTER TABLE "new_PurchaseOrder" RENAME TO "PurchaseOrder";
CREATE UNIQUE INDEX "PurchaseOrder_poNumber_key" ON "PurchaseOrder"("poNumber");
CREATE INDEX "PurchaseOrder_businessId_status_idx" ON "PurchaseOrder"("businessId", "status");
CREATE INDEX "PurchaseOrder_businessId_supplierId_idx" ON "PurchaseOrder"("businessId", "supplierId");
CREATE INDEX "PurchaseOrder_businessId_jobId_idx" ON "PurchaseOrder"("businessId", "jobId");
CREATE INDEX "PurchaseOrder_invoiceId_idx" ON "PurchaseOrder"("invoiceId");
CREATE INDEX "PurchaseOrder_organizationId_idx" ON "PurchaseOrder"("organizationId");
CREATE TABLE "new_TaxAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "employmentIncomePence" BIGINT NOT NULL DEFAULT 0,
    "savingsIncomePence" BIGINT NOT NULL DEFAULT 0,
    "dividendsIncomePence" BIGINT NOT NULL DEFAULT 0,
    "propertyIncomePence" BIGINT NOT NULL DEFAULT 0,
    "pensionContributionsPence" BIGINT NOT NULL DEFAULT 0,
    "marriageAllowancePence" BIGINT NOT NULL DEFAULT 0,
    "studentLoanPence" BIGINT NOT NULL DEFAULT 0,
    "studentLoanPlan" TEXT NOT NULL DEFAULT 'NONE',
    "giftAidPence" BIGINT NOT NULL DEFAULT 0,
    "blindPersonAllowance" BOOLEAN NOT NULL DEFAULT false,
    "childBenefitAmountPence" BIGINT NOT NULL DEFAULT 0,
    "statePensionPence" BIGINT NOT NULL DEFAULT 0,
    "taxAlreadyPaidPence" BIGINT NOT NULL DEFAULT 0,
    "paymentsOnAccountPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TaxAdjustment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TaxAdjustment" ("businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "organizationId", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt") SELECT "businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "organizationId", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt" FROM "TaxAdjustment";
DROP TABLE "TaxAdjustment";
ALTER TABLE "new_TaxAdjustment" RENAME TO "TaxAdjustment";
CREATE INDEX "TaxAdjustment_businessId_taxYear_idx" ON "TaxAdjustment"("businessId", "taxYear");
CREATE INDEX "TaxAdjustment_organizationId_idx" ON "TaxAdjustment"("organizationId");
CREATE UNIQUE INDEX "TaxAdjustment_businessId_taxYear_key" ON "TaxAdjustment"("businessId", "taxYear");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "TimeTrackingSettings_businessId_key" ON "TimeTrackingSettings"("businessId");

-- CreateIndex
CREATE INDEX "TimeEntry_businessId_userId_startedAt_idx" ON "TimeEntry"("businessId", "userId", "startedAt");

-- CreateIndex
CREATE INDEX "TimeEntry_businessId_calendarEventId_idx" ON "TimeEntry"("businessId", "calendarEventId");

-- CreateIndex
CREATE INDEX "GpsLog_timeEntryId_recordedAt_idx" ON "GpsLog"("timeEntryId", "recordedAt");
