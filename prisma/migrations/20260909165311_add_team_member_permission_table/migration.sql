/*
  Warnings:

  - Added the required column `organizationId` to the `Asset` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `AuditEvent` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `BankImport` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `BankTransaction` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `Client` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `EmailRecord` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `Invoice` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `LineItemCategoryMapping` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `MileageLog` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `Receipt` table without a default value. This is not possible if the table is not empty.
  - Added the required column `organizationId` to the `VatComputation` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "metadata" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "businessId" TEXT,
    "actorId" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AiGeneration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "model" TEXT,
    "prompt" TEXT NOT NULL,
    "rawResponse" TEXT,
    "validated" TEXT,
    "status" TEXT NOT NULL,
    "errorCode" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGeneration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGeneration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGeneration_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AiGeneration_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AiGeneration" ("businessId", "createdAt", "errorCode", "id", "invoiceId", "model", "prompt", "quotationId", "rawResponse", "status", "type", "userId", "validated") SELECT "businessId", "createdAt", "errorCode", "id", "invoiceId", "model", "prompt", "quotationId", "rawResponse", "status", "type", "userId", "validated" FROM "AiGeneration";
DROP TABLE "AiGeneration";
ALTER TABLE "new_AiGeneration" RENAME TO "AiGeneration";
CREATE INDEX "AiGeneration_businessId_createdAt_idx" ON "AiGeneration"("businessId", "createdAt");
CREATE INDEX "AiGeneration_quotationId_idx" ON "AiGeneration"("quotationId");
CREATE INDEX "AiGeneration_invoiceId_idx" ON "AiGeneration"("invoiceId");
CREATE INDEX "AiGeneration_organizationId_idx" ON "AiGeneration"("organizationId");
CREATE TABLE "new_Asset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "purchaseDate" DATETIME,
    "purchaseCostPence" BIGINT NOT NULL,
    "depreciationMethod" TEXT NOT NULL DEFAULT 'STRAIGHT_LINE',
    "usefulLifeMonths" INTEGER NOT NULL DEFAULT 60,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Asset_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Asset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Asset" ("businessId", "createdAt", "depreciationMethod", "description", "id", "name", "purchaseCostPence", "purchaseDate", "status", "updatedAt", "usefulLifeMonths") SELECT "businessId", "createdAt", "depreciationMethod", "description", "id", "name", "purchaseCostPence", "purchaseDate", "status", "updatedAt", "usefulLifeMonths" FROM "Asset";
DROP TABLE "Asset";
ALTER TABLE "new_Asset" RENAME TO "Asset";
CREATE INDEX "Asset_businessId_status_idx" ON "Asset"("businessId", "status");
CREATE INDEX "Asset_organizationId_idx" ON "Asset"("organizationId");
CREATE TABLE "new_Attachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT,
    "kind" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BLOB,
    "storagePath" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sha256" TEXT,
    CONSTRAINT "Attachment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Attachment_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Attachment" ("businessId", "contentType", "createdAt", "data", "filename", "id", "kind", "quotationId", "sha256", "sizeBytes", "sortOrder", "storagePath") SELECT "businessId", "contentType", "createdAt", "data", "filename", "id", "kind", "quotationId", "sha256", "sizeBytes", "sortOrder", "storagePath" FROM "Attachment";
DROP TABLE "Attachment";
ALTER TABLE "new_Attachment" RENAME TO "Attachment";
CREATE INDEX "Attachment_businessId_kind_idx" ON "Attachment"("businessId", "kind");
CREATE INDEX "Attachment_quotationId_idx" ON "Attachment"("quotationId");
CREATE INDEX "Attachment_organizationId_idx" ON "Attachment"("organizationId");
CREATE TABLE "new_AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "recurringInvoiceId" TEXT,
    "action" TEXT NOT NULL,
    "metadataJson" TEXT,
    "ip" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_recurringInvoiceId_fkey" FOREIGN KEY ("recurringInvoiceId") REFERENCES "RecurringInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AuditEvent" ("action", "businessId", "createdAt", "id", "invoiceId", "ip", "metadataJson", "quotationId", "recurringInvoiceId", "userId") SELECT "action", "businessId", "createdAt", "id", "invoiceId", "ip", "metadataJson", "quotationId", "recurringInvoiceId", "userId" FROM "AuditEvent";
DROP TABLE "AuditEvent";
ALTER TABLE "new_AuditEvent" RENAME TO "AuditEvent";
CREATE INDEX "AuditEvent_businessId_createdAt_idx" ON "AuditEvent"("businessId", "createdAt");
CREATE INDEX "AuditEvent_quotationId_idx" ON "AuditEvent"("quotationId");
CREATE INDEX "AuditEvent_invoiceId_idx" ON "AuditEvent"("invoiceId");
CREATE INDEX "AuditEvent_organizationId_idx" ON "AuditEvent"("organizationId");
CREATE TABLE "new_BankImport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "transactionCount" INTEGER NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankImport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BankImport" ("businessId", "createdAt", "filename", "id", "matchedCount", "originalFilename", "transactionCount") SELECT "businessId", "createdAt", "filename", "id", "matchedCount", "originalFilename", "transactionCount" FROM "BankImport";
DROP TABLE "BankImport";
ALTER TABLE "new_BankImport" RENAME TO "BankImport";
CREATE INDEX "BankImport_businessId_createdAt_idx" ON "BankImport"("businessId", "createdAt");
CREATE INDEX "BankImport_organizationId_idx" ON "BankImport"("organizationId");
CREATE TABLE "new_BankTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bankImportId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "matchedExpenseId" TEXT,
    "matchedInvoiceId" TEXT,
    "matchedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankTransaction_bankImportId_fkey" FOREIGN KEY ("bankImportId") REFERENCES "BankImport" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankTransaction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankTransaction_matchedExpenseId_fkey" FOREIGN KEY ("matchedExpenseId") REFERENCES "BusinessExpense" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BankTransaction_matchedInvoiceId_fkey" FOREIGN KEY ("matchedInvoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_BankTransaction" ("amountPence", "bankImportId", "businessId", "createdAt", "date", "description", "id", "matchedAt", "matchedExpenseId", "matchedInvoiceId", "reference", "status") SELECT "amountPence", "bankImportId", "businessId", "createdAt", "date", "description", "id", "matchedAt", "matchedExpenseId", "matchedInvoiceId", "reference", "status" FROM "BankTransaction";
DROP TABLE "BankTransaction";
ALTER TABLE "new_BankTransaction" RENAME TO "BankTransaction";
CREATE INDEX "BankTransaction_businessId_status_idx" ON "BankTransaction"("businessId", "status");
CREATE INDEX "BankTransaction_businessId_date_idx" ON "BankTransaction"("businessId", "date");
CREATE INDEX "BankTransaction_bankImportId_idx" ON "BankTransaction"("bankImportId");
CREATE INDEX "BankTransaction_matchedExpenseId_idx" ON "BankTransaction"("matchedExpenseId");
CREATE INDEX "BankTransaction_matchedInvoiceId_idx" ON "BankTransaction"("matchedInvoiceId");
CREATE INDEX "BankTransaction_organizationId_idx" ON "BankTransaction"("organizationId");
CREATE TABLE "new_Business" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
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
    "invoiceSeq" INTEGER NOT NULL DEFAULT 0,
    "creditNoteSeq" INTEGER NOT NULL DEFAULT 0,
    "paymentSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Business_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Business" ("addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "creditNoteSeq", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "paymentSeq", "phone", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website") SELECT "addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "creditNoteSeq", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "paymentSeq", "phone", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website" FROM "Business";
DROP TABLE "Business";
ALTER TABLE "new_Business" RENAME TO "Business";
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");
CREATE INDEX "Business_organizationId_idx" ON "Business"("organizationId");
CREATE TABLE "new_BusinessExpense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxQuarterId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "receiptPath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessExpense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessExpense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessExpense_taxQuarterId_fkey" FOREIGN KEY ("taxQuarterId") REFERENCES "TaxQuarter" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessExpense_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_BusinessExpense" ("amountPence", "businessId", "createdAt", "date", "description", "hmrcCategoryId", "id", "receiptPath", "taxQuarterId", "updatedAt") SELECT "amountPence", "businessId", "createdAt", "date", "description", "hmrcCategoryId", "id", "receiptPath", "taxQuarterId", "updatedAt" FROM "BusinessExpense";
DROP TABLE "BusinessExpense";
ALTER TABLE "new_BusinessExpense" RENAME TO "BusinessExpense";
CREATE INDEX "BusinessExpense_businessId_taxQuarterId_idx" ON "BusinessExpense"("businessId", "taxQuarterId");
CREATE INDEX "BusinessExpense_businessId_date_idx" ON "BusinessExpense"("businessId", "date");
CREATE INDEX "BusinessExpense_organizationId_idx" ON "BusinessExpense"("organizationId");
CREATE TABLE "new_BusinessSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "vatNumber" TEXT,
    "isVatRegistered" BOOLEAN NOT NULL DEFAULT false,
    "invoiceNumberFormat" TEXT NOT NULL DEFAULT 'INV-{SEQ:5}-{YYYY}',
    "creditNoteNumberFormat" TEXT NOT NULL DEFAULT 'CN-{SEQ:5}-{YYYY}',
    "defaultInvoicePaymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 30 days of the invoice date.',
    "defaultInvoicePaymentDays" INTEGER NOT NULL DEFAULT 30,
    "statutoryInterestBaseRateBp" INTEGER NOT NULL DEFAULT 500,
    "aiPrivacyMode" BOOLEAN NOT NULL DEFAULT false,
    "accountingMethod" TEXT NOT NULL DEFAULT 'cash',
    "paymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 14 days of the quotation issue date.',
    "validityDays" INTEGER NOT NULL DEFAULT 30,
    "defaultLabourMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "defaultMaterialMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "defaultOverheadPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultProfitPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultContingencyPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultDiscountType" TEXT NOT NULL DEFAULT 'PERCENT',
    "defaultDiscountValueBp" INTEGER NOT NULL DEFAULT 0,
    "defaultLabourRatePence" BIGINT,
    "defaultTermsAndConditions" TEXT NOT NULL DEFAULT 'Standard terms and conditions apply.',
    "includeCancellationNotice" BOOLEAN NOT NULL DEFAULT true,
    "defaultVariationClause" TEXT NOT NULL DEFAULT 'Any variations to the agreed scope of £200 or more will be quoted separately and require written approval before work commences. Variations under £200 will be agreed verbally on-site and added to the final invoice as a separate line.',
    "defaultDayRatePence" BIGINT,
    "defaultCalloutRatePence" BIGINT,
    "priceFluctuationThresholdBp" INTEGER NOT NULL DEFAULT 500,
    "priceFixPeriodDays" INTEGER NOT NULL DEFAULT 30,
    "defaultDepositPercentBp" INTEGER,
    "requireDeposit" BOOLEAN NOT NULL DEFAULT false,
    "bankAccountName" TEXT,
    "bankSortCode" TEXT,
    "bankAccountNumber" TEXT,
    "bankName" TEXT,
    "quoteNumberFormat" TEXT NOT NULL DEFAULT 'QT-{SEQ:5}-{YYYY}',
    "businessHours" TEXT,
    "defaultEmailSubject" TEXT NOT NULL DEFAULT 'Your quotation {QUOTE_NUMBER}',
    "defaultEmailMessage" TEXT NOT NULL DEFAULT 'Dear {CLIENT_NAME},

Please find attached our quotation {QUOTE_NUMBER} for your consideration.

To accept this quotation, reply to this email with "I accept quotation {QUOTE_NUMBER}".

Please note you have the right to cancel this contract within 14 days of acceptance. For full details, see the cancellation notice in the attached quotation.

If you have any questions, please do not hesitate to contact us.

Kind regards,
{BUSINESS_NAME}

Site photos are attached separately where available.',
    "recurringInvoiceRemindDays" INTEGER NOT NULL DEFAULT 3,
    "reminderConfigJson" TEXT,
    "mileageRateConfig" TEXT,
    "utrNumber" TEXT,
    "nin" TEXT,
    "dateOfBirth" DATETIME,
    "businessDescription" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_BusinessSettings" ("accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessDescription", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "dateOfBirth", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "nin", "organizationId", "paymentTerms", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "updatedAt", "utrNumber", "validityDays", "vatNumber", "vatRateBp") SELECT "accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessDescription", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "dateOfBirth", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "nin", "organizationId", "paymentTerms", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "updatedAt", "utrNumber", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE INDEX "BusinessSettings_organizationId_idx" ON "BusinessSettings"("organizationId");
CREATE TABLE "new_CalendarEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "title" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "endDate" DATETIME,
    "notes" TEXT,
    "assignedToId" TEXT,
    "createdById" TEXT,
    "googleEventId" TEXT,
    "syncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CalendarEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CalendarEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CalendarEvent_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CalendarEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CalendarEvent" ("businessId", "createdAt", "date", "endDate", "googleEventId", "id", "notes", "syncedAt", "title", "updatedAt") SELECT "businessId", "createdAt", "date", "endDate", "googleEventId", "id", "notes", "syncedAt", "title", "updatedAt" FROM "CalendarEvent";
DROP TABLE "CalendarEvent";
ALTER TABLE "new_CalendarEvent" RENAME TO "CalendarEvent";
CREATE INDEX "CalendarEvent_businessId_date_idx" ON "CalendarEvent"("businessId", "date");
CREATE INDEX "CalendarEvent_organizationId_idx" ON "CalendarEvent"("organizationId");
CREATE INDEX "CalendarEvent_assignedToId_idx" ON "CalendarEvent"("assignedToId");
CREATE TABLE "new_CapitalAllowanceClaim" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "assetName" TEXT NOT NULL,
    "allowanceType" TEXT NOT NULL DEFAULT 'AIA',
    "originalCostPence" BIGINT NOT NULL DEFAULT 0,
    "poolValuePence" BIGINT NOT NULL DEFAULT 0,
    "claimAmountPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CapitalAllowanceClaim_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CapitalAllowanceClaim_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CapitalAllowanceClaim" ("allowanceType", "assetName", "businessId", "claimAmountPence", "createdAt", "id", "originalCostPence", "poolValuePence", "taxYear", "updatedAt") SELECT "allowanceType", "assetName", "businessId", "claimAmountPence", "createdAt", "id", "originalCostPence", "poolValuePence", "taxYear", "updatedAt" FROM "CapitalAllowanceClaim";
DROP TABLE "CapitalAllowanceClaim";
ALTER TABLE "new_CapitalAllowanceClaim" RENAME TO "CapitalAllowanceClaim";
CREATE INDEX "CapitalAllowanceClaim_businessId_taxYear_idx" ON "CapitalAllowanceClaim"("businessId", "taxYear");
CREATE INDEX "CapitalAllowanceClaim_organizationId_idx" ON "CapitalAllowanceClaim"("organizationId");
CREATE TABLE "new_CapitalGain" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "assetDescription" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "acquisitionDate" DATETIME,
    "acquisitionCostPence" BIGINT NOT NULL DEFAULT 0,
    "disposalDate" DATETIME,
    "disposalProceedsPence" BIGINT NOT NULL DEFAULT 0,
    "allowableCostsPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CapitalGain_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CapitalGain_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CapitalGain" ("acquisitionCostPence", "acquisitionDate", "allowableCostsPence", "assetDescription", "businessId", "category", "createdAt", "disposalDate", "disposalProceedsPence", "id", "taxYear", "updatedAt") SELECT "acquisitionCostPence", "acquisitionDate", "allowableCostsPence", "assetDescription", "businessId", "category", "createdAt", "disposalDate", "disposalProceedsPence", "id", "taxYear", "updatedAt" FROM "CapitalGain";
DROP TABLE "CapitalGain";
ALTER TABLE "new_CapitalGain" RENAME TO "CapitalGain";
CREATE INDEX "CapitalGain_businessId_taxYear_idx" ON "CapitalGain"("businessId", "taxYear");
CREATE INDEX "CapitalGain_organizationId_idx" ON "CapitalGain"("organizationId");
CREATE TABLE "new_CisDeduction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "amountPence" BIGINT NOT NULL,
    "rate" INTEGER NOT NULL,
    "deductionDate" DATETIME NOT NULL,
    "notes" TEXT,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CisDeduction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CisDeduction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CisDeduction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CisDeduction" ("amountPence", "businessId", "deductionDate", "id", "invoiceId", "notes", "rate", "recordedAt") SELECT "amountPence", "businessId", "deductionDate", "id", "invoiceId", "notes", "rate", "recordedAt" FROM "CisDeduction";
DROP TABLE "CisDeduction";
ALTER TABLE "new_CisDeduction" RENAME TO "CisDeduction";
CREATE INDEX "CisDeduction_businessId_idx" ON "CisDeduction"("businessId");
CREATE INDEX "CisDeduction_invoiceId_idx" ON "CisDeduction"("invoiceId");
CREATE INDEX "CisDeduction_businessId_recordedAt_idx" ON "CisDeduction"("businessId", "recordedAt");
CREATE INDEX "CisDeduction_organizationId_idx" ON "CisDeduction"("organizationId");
CREATE TABLE "new_Client" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyName" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "county" TEXT,
    "postcode" TEXT,
    "phone" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "website" TEXT,
    "vatNumber" TEXT,
    "notes" TEXT,
    "customValues" JSONB,
    "emailChaserOptOut" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Client_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Client_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Client" ("addressLine1", "addressLine2", "businessId", "city", "companyName", "county", "createdAt", "customValues", "deletedAt", "email", "emailChaserOptOut", "id", "mobile", "name", "notes", "phone", "postcode", "updatedAt", "vatNumber", "website") SELECT "addressLine1", "addressLine2", "businessId", "city", "companyName", "county", "createdAt", "customValues", "deletedAt", "email", "emailChaserOptOut", "id", "mobile", "name", "notes", "phone", "postcode", "updatedAt", "vatNumber", "website" FROM "Client";
DROP TABLE "Client";
ALTER TABLE "new_Client" RENAME TO "Client";
CREATE INDEX "Client_businessId_name_idx" ON "Client"("businessId", "name");
CREATE INDEX "Client_businessId_deletedAt_idx" ON "Client"("businessId", "deletedAt");
CREATE INDEX "Client_organizationId_idx" ON "Client"("organizationId");
CREATE TABLE "new_ClientCustomField" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'TEXT',
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClientCustomField_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ClientCustomField_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ClientCustomField" ("businessId", "createdAt", "id", "name", "type", "updatedAt") SELECT "businessId", "createdAt", "id", "name", "type", "updatedAt" FROM "ClientCustomField";
DROP TABLE "ClientCustomField";
ALTER TABLE "new_ClientCustomField" RENAME TO "ClientCustomField";
CREATE INDEX "ClientCustomField_businessId_idx" ON "ClientCustomField"("businessId");
CREATE INDEX "ClientCustomField_organizationId_idx" ON "ClientCustomField"("organizationId");
CREATE UNIQUE INDEX "ClientCustomField_businessId_name_key" ON "ClientCustomField"("businessId", "name");
CREATE TABLE "new_DividendIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "companyName" TEXT NOT NULL,
    "shareClass" TEXT,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "taxCreditPence" BIGINT NOT NULL DEFAULT 0,
    "paymentDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DividendIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DividendIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DividendIncome" ("amountPence", "businessId", "companyName", "createdAt", "id", "paymentDate", "shareClass", "taxCreditPence", "taxYear", "updatedAt") SELECT "amountPence", "businessId", "companyName", "createdAt", "id", "paymentDate", "shareClass", "taxCreditPence", "taxYear", "updatedAt" FROM "DividendIncome";
DROP TABLE "DividendIncome";
ALTER TABLE "new_DividendIncome" RENAME TO "DividendIncome";
CREATE INDEX "DividendIncome_businessId_taxYear_idx" ON "DividendIncome"("businessId", "taxYear");
CREATE INDEX "DividendIncome_organizationId_idx" ON "DividendIncome"("organizationId");
CREATE TABLE "new_EmailRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT,
    "provider" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" DATETIME,
    "deliveredAt" DATETIME,
    "openedAt" DATETIME,
    "retainedUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmailRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmailRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmailRecord_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EmailRecord_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_EmailRecord" ("attempts", "body", "businessId", "createdAt", "deliveredAt", "error", "id", "invoiceId", "openedAt", "provider", "providerMessageId", "quotationId", "retainedUntil", "sentAt", "status", "subject", "to", "updatedAt") SELECT "attempts", "body", "businessId", "createdAt", "deliveredAt", "error", "id", "invoiceId", "openedAt", "provider", "providerMessageId", "quotationId", "retainedUntil", "sentAt", "status", "subject", "to", "updatedAt" FROM "EmailRecord";
DROP TABLE "EmailRecord";
ALTER TABLE "new_EmailRecord" RENAME TO "EmailRecord";
CREATE INDEX "EmailRecord_businessId_createdAt_idx" ON "EmailRecord"("businessId", "createdAt");
CREATE INDEX "EmailRecord_quotationId_idx" ON "EmailRecord"("quotationId");
CREATE INDEX "EmailRecord_invoiceId_idx" ON "EmailRecord"("invoiceId");
CREATE INDEX "EmailRecord_providerMessageId_idx" ON "EmailRecord"("providerMessageId");
CREATE INDEX "EmailRecord_organizationId_idx" ON "EmailRecord"("organizationId");
CREATE TABLE "new_EmploymentIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "employerName" TEXT NOT NULL,
    "payeReference" TEXT,
    "taxCode" TEXT,
    "dateStarted" DATETIME,
    "dateEnded" DATETIME,
    "grossPayPence" BIGINT NOT NULL DEFAULT 0,
    "taxDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "nicDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "benefitsInKindPence" BIGINT NOT NULL DEFAULT 0,
    "expensesBenefitPence" BIGINT NOT NULL DEFAULT 0,
    "statutoryPaymentsPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmploymentIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmploymentIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EmploymentIncome" ("benefitsInKindPence", "businessId", "createdAt", "dateEnded", "dateStarted", "employerName", "expensesBenefitPence", "grossPayPence", "id", "nicDeductedPence", "payeReference", "statutoryPaymentsPence", "taxCode", "taxDeductedPence", "taxYear", "updatedAt") SELECT "benefitsInKindPence", "businessId", "createdAt", "dateEnded", "dateStarted", "employerName", "expensesBenefitPence", "grossPayPence", "id", "nicDeductedPence", "payeReference", "statutoryPaymentsPence", "taxCode", "taxDeductedPence", "taxYear", "updatedAt" FROM "EmploymentIncome";
DROP TABLE "EmploymentIncome";
ALTER TABLE "new_EmploymentIncome" RENAME TO "EmploymentIncome";
CREATE INDEX "EmploymentIncome_businessId_taxYear_idx" ON "EmploymentIncome"("businessId", "taxYear");
CREATE INDEX "EmploymentIncome_organizationId_idx" ON "EmploymentIncome"("organizationId");
CREATE TABLE "new_FloorPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "calibrationScalePxPerM" REAL,
    "calibrationNote" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UPLOADING',
    "roomsJson" TEXT,
    "rawAiResponse" TEXT,
    "model" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" DATETIME,
    CONSTRAINT "FloorPlan_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FloorPlan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FloorPlan_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_FloorPlan" ("businessId", "calibrationNote", "calibrationScalePxPerM", "createdAt", "id", "mimeType", "model", "originalFilename", "processedAt", "quotationId", "rawAiResponse", "roomsJson", "sizeBytes", "status", "storagePath") SELECT "businessId", "calibrationNote", "calibrationScalePxPerM", "createdAt", "id", "mimeType", "model", "originalFilename", "processedAt", "quotationId", "rawAiResponse", "roomsJson", "sizeBytes", "status", "storagePath" FROM "FloorPlan";
DROP TABLE "FloorPlan";
ALTER TABLE "new_FloorPlan" RENAME TO "FloorPlan";
CREATE INDEX "FloorPlan_businessId_idx" ON "FloorPlan"("businessId");
CREATE INDEX "FloorPlan_quotationId_idx" ON "FloorPlan"("quotationId");
CREATE INDEX "FloorPlan_organizationId_idx" ON "FloorPlan"("organizationId");
CREATE TABLE "new_GiftAidDonation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "charityName" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "donationDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GiftAidDonation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GiftAidDonation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_GiftAidDonation" ("amountPence", "businessId", "charityName", "createdAt", "donationDate", "id", "taxYear", "updatedAt") SELECT "amountPence", "businessId", "charityName", "createdAt", "donationDate", "id", "taxYear", "updatedAt" FROM "GiftAidDonation";
DROP TABLE "GiftAidDonation";
ALTER TABLE "new_GiftAidDonation" RENAME TO "GiftAidDonation";
CREATE INDEX "GiftAidDonation_businessId_taxYear_idx" ON "GiftAidDonation"("businessId", "taxYear");
CREATE INDEX "GiftAidDonation_organizationId_idx" ON "GiftAidDonation"("organizationId");
CREATE TABLE "new_Invitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "teamId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviterId" TEXT NOT NULL,
    CONSTRAINT "Invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Invitation" ("createdAt", "email", "expiresAt", "id", "inviterId", "organizationId", "role", "status", "teamId") SELECT "createdAt", "email", "expiresAt", "id", "inviterId", "organizationId", "role", "status", "teamId" FROM "Invitation";
DROP TABLE "Invitation";
ALTER TABLE "new_Invitation" RENAME TO "Invitation";
CREATE INDEX "Invitation_organizationId_idx" ON "Invitation"("organizationId");
CREATE INDEX "Invitation_email_idx" ON "Invitation"("email");
CREATE TABLE "new_Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "sourceQuotationId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'INVOICE',
    "creditNoteOfId" TEXT,
    "creditNoteReason" TEXT,
    "generatedFromRecurringId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "clientIsBusiness" BOOLEAN NOT NULL DEFAULT true,
    "isVatRegistered" BOOLEAN NOT NULL DEFAULT false,
    "vatNumber" TEXT,
    "billToName" TEXT,
    "billToCompanyName" TEXT,
    "billToAddressLine1" TEXT,
    "billToAddressLine2" TEXT,
    "billToCity" TEXT,
    "billToCounty" TEXT,
    "billToPostcode" TEXT,
    "billToPhone" TEXT,
    "billToEmail" TEXT,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "isCisReverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "cisDeductionRate" INTEGER NOT NULL DEFAULT 2000,
    "cisVatWouldHaveBeenPence" BIGINT,
    "statutoryInterestBaseRateBp" INTEGER NOT NULL DEFAULT 500,
    "paymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 30 days of the invoice date.',
    "paymentDueDays" INTEGER NOT NULL DEFAULT 30,
    "issuedAt" DATETIME,
    "dueAt" DATETIME,
    "sentAt" DATETIME,
    "paidAt" DATETIME,
    "voidedAt" DATETIME,
    "voidReason" TEXT,
    "retainedUntil" DATETIME,
    "netSubtotalPence" BIGINT,
    "vatAmountPence" BIGINT,
    "grandTotalPence" BIGINT,
    "isComputed" BOOLEAN NOT NULL DEFAULT false,
    "aiWarningsJson" TEXT,
    "aiReviewedAt" DATETIME,
    "aiReviewedBy" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "updatedByUserId" TEXT,
    "assignedToId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_creditNoteOfId_fkey" FOREIGN KEY ("creditNoteOfId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_generatedFromRecurringId_fkey" FOREIGN KEY ("generatedFromRecurringId") REFERENCES "RecurringInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Invoice_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Invoice" ("aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "billToAddressLine1", "billToAddressLine2", "billToCity", "billToCompanyName", "billToCounty", "billToEmail", "billToName", "billToPhone", "billToPostcode", "businessId", "cisDeductionRate", "cisVatWouldHaveBeenPence", "clientId", "clientIsBusiness", "createdAt", "createdById", "creditNoteOfId", "creditNoteReason", "currency", "description", "dueAt", "generatedFromRecurringId", "grandTotalPence", "id", "invoiceNumber", "isCisReverseCharge", "isComputed", "isVatRegistered", "issuedAt", "netSubtotalPence", "paidAt", "paymentDueDays", "paymentTerms", "retainedUntil", "revision", "sentAt", "sourceQuotationId", "status", "statutoryInterestBaseRateBp", "title", "type", "updatedAt", "updatedByUserId", "vatAmountPence", "vatNumber", "vatRateBp", "voidReason", "voidedAt") SELECT "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "billToAddressLine1", "billToAddressLine2", "billToCity", "billToCompanyName", "billToCounty", "billToEmail", "billToName", "billToPhone", "billToPostcode", "businessId", "cisDeductionRate", "cisVatWouldHaveBeenPence", "clientId", "clientIsBusiness", "createdAt", "createdById", "creditNoteOfId", "creditNoteReason", "currency", "description", "dueAt", "generatedFromRecurringId", "grandTotalPence", "id", "invoiceNumber", "isCisReverseCharge", "isComputed", "isVatRegistered", "issuedAt", "netSubtotalPence", "paidAt", "paymentDueDays", "paymentTerms", "retainedUntil", "revision", "sentAt", "sourceQuotationId", "status", "statutoryInterestBaseRateBp", "title", "type", "updatedAt", "updatedByUserId", "vatAmountPence", "vatNumber", "vatRateBp", "voidReason", "voidedAt" FROM "Invoice";
DROP TABLE "Invoice";
ALTER TABLE "new_Invoice" RENAME TO "Invoice";
CREATE INDEX "Invoice_businessId_status_idx" ON "Invoice"("businessId", "status");
CREATE INDEX "Invoice_businessId_createdAt_idx" ON "Invoice"("businessId", "createdAt");
CREATE INDEX "Invoice_businessId_type_idx" ON "Invoice"("businessId", "type");
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");
CREATE INDEX "Invoice_creditNoteOfId_idx" ON "Invoice"("creditNoteOfId");
CREATE INDEX "Invoice_organizationId_idx" ON "Invoice"("organizationId");
CREATE INDEX "Invoice_assignedToId_idx" ON "Invoice"("assignedToId");
CREATE UNIQUE INDEX "Invoice_businessId_invoiceNumber_key" ON "Invoice"("businessId", "invoiceNumber");
CREATE TABLE "new_InvoicePayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "amountPence" BIGINT NOT NULL,
    "paymentRef" TEXT,
    "method" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT,
    "chequeNumber" TEXT,
    "chequeDate" DATETIME,
    "clearedAt" DATETIME,
    "bouncedAt" DATETIME,
    "bounceReason" TEXT,
    CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InvoicePayment" ("amountPence", "bounceReason", "bouncedAt", "businessId", "chequeDate", "chequeNumber", "clearedAt", "createdAt", "id", "invoiceId", "method", "notes", "paymentRef", "receivedAt", "recordedById", "reference", "status") SELECT "amountPence", "bounceReason", "bouncedAt", "businessId", "chequeDate", "chequeNumber", "clearedAt", "createdAt", "id", "invoiceId", "method", "notes", "paymentRef", "receivedAt", "recordedById", "reference", "status" FROM "InvoicePayment";
DROP TABLE "InvoicePayment";
ALTER TABLE "new_InvoicePayment" RENAME TO "InvoicePayment";
CREATE INDEX "InvoicePayment_businessId_idx" ON "InvoicePayment"("businessId");
CREATE INDEX "InvoicePayment_invoiceId_receivedAt_idx" ON "InvoicePayment"("invoiceId", "receivedAt");
CREATE INDEX "InvoicePayment_recordedById_idx" ON "InvoicePayment"("recordedById");
CREATE INDEX "InvoicePayment_paymentRef_idx" ON "InvoicePayment"("paymentRef");
CREATE INDEX "InvoicePayment_organizationId_idx" ON "InvoicePayment"("organizationId");
CREATE TABLE "new_JobCosting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNING',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JobCosting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobCosting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobCosting_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "JobCosting_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_JobCosting" ("businessId", "completedAt", "createdAt", "id", "invoiceId", "quotationId", "startedAt", "status", "title", "updatedAt") SELECT "businessId", "completedAt", "createdAt", "id", "invoiceId", "quotationId", "startedAt", "status", "title", "updatedAt" FROM "JobCosting";
DROP TABLE "JobCosting";
ALTER TABLE "new_JobCosting" RENAME TO "JobCosting";
CREATE UNIQUE INDEX "JobCosting_quotationId_key" ON "JobCosting"("quotationId");
CREATE UNIQUE INDEX "JobCosting_invoiceId_key" ON "JobCosting"("invoiceId");
CREATE INDEX "JobCosting_businessId_status_idx" ON "JobCosting"("businessId", "status");
CREATE INDEX "JobCosting_businessId_createdAt_idx" ON "JobCosting"("businessId", "createdAt");
CREATE INDEX "JobCosting_organizationId_idx" ON "JobCosting"("organizationId");
CREATE TABLE "new_LineItemCategoryMapping" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "lineItemCategoryId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LineItemCategoryMapping_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LineItemCategoryMapping_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LineItemCategoryMapping_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_LineItemCategoryMapping" ("businessId", "createdAt", "hmrcCategoryId", "id", "lineItemCategoryId", "updatedAt") SELECT "businessId", "createdAt", "hmrcCategoryId", "id", "lineItemCategoryId", "updatedAt" FROM "LineItemCategoryMapping";
DROP TABLE "LineItemCategoryMapping";
ALTER TABLE "new_LineItemCategoryMapping" RENAME TO "LineItemCategoryMapping";
CREATE INDEX "LineItemCategoryMapping_businessId_idx" ON "LineItemCategoryMapping"("businessId");
CREATE INDEX "LineItemCategoryMapping_organizationId_idx" ON "LineItemCategoryMapping"("organizationId");
CREATE UNIQUE INDEX "LineItemCategoryMapping_businessId_lineItemCategoryId_key" ON "LineItemCategoryMapping"("businessId", "lineItemCategoryId");
CREATE TABLE "new_Member" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Member_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Member" ("createdAt", "id", "organizationId", "role", "userId") SELECT "createdAt", "id", "organizationId", "role", "userId" FROM "Member";
DROP TABLE "Member";
ALTER TABLE "new_Member" RENAME TO "Member";
CREATE INDEX "Member_organizationId_idx" ON "Member"("organizationId");
CREATE INDEX "Member_userId_idx" ON "Member"("userId");
CREATE UNIQUE INDEX "Member_organizationId_userId_key" ON "Member"("organizationId", "userId");
CREATE TABLE "new_MileageLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "fromPostcode" TEXT,
    "toPostcode" TEXT,
    "distanceSource" TEXT,
    "purpose" TEXT NOT NULL,
    "distanceMiles" REAL NOT NULL,
    "ratePerMilePence" INTEGER NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "vehicleType" TEXT NOT NULL DEFAULT 'car',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MileageLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MileageLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_MileageLog" ("amountPence", "businessId", "createdAt", "date", "distanceMiles", "distanceSource", "fromAddress", "fromPostcode", "id", "notes", "purpose", "ratePerMilePence", "toAddress", "toPostcode", "updatedAt", "vehicleType") SELECT "amountPence", "businessId", "createdAt", "date", "distanceMiles", "distanceSource", "fromAddress", "fromPostcode", "id", "notes", "purpose", "ratePerMilePence", "toAddress", "toPostcode", "updatedAt", "vehicleType" FROM "MileageLog";
DROP TABLE "MileageLog";
ALTER TABLE "new_MileageLog" RENAME TO "MileageLog";
CREATE INDEX "MileageLog_businessId_date_idx" ON "MileageLog"("businessId", "date");
CREATE INDEX "MileageLog_businessId_createdAt_idx" ON "MileageLog"("businessId", "createdAt");
CREATE INDEX "MileageLog_organizationId_idx" ON "MileageLog"("organizationId");
CREATE TABLE "new_PensionContribution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "schemeType" TEXT NOT NULL DEFAULT 'RELIEF_AT_SOURCE',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "isOneOff" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PensionContribution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PensionContribution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PensionContribution" ("businessId", "createdAt", "grossAmountPence", "id", "isOneOff", "providerName", "schemeType", "taxYear", "updatedAt") SELECT "businessId", "createdAt", "grossAmountPence", "id", "isOneOff", "providerName", "schemeType", "taxYear", "updatedAt" FROM "PensionContribution";
DROP TABLE "PensionContribution";
ALTER TABLE "new_PensionContribution" RENAME TO "PensionContribution";
CREATE INDEX "PensionContribution_businessId_taxYear_idx" ON "PensionContribution"("businessId", "taxYear");
CREATE INDEX "PensionContribution_organizationId_idx" ON "PensionContribution"("organizationId");
CREATE TABLE "new_PropertyIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "propertyAddress" TEXT NOT NULL,
    "propertyType" TEXT NOT NULL DEFAULT 'OTHER_UK',
    "rentReceivedPence" BIGINT NOT NULL DEFAULT 0,
    "premiumPence" BIGINT NOT NULL DEFAULT 0,
    "reversePremiumPence" BIGINT NOT NULL DEFAULT 0,
    "repairsPence" BIGINT NOT NULL DEFAULT 0,
    "agentFeesPence" BIGINT NOT NULL DEFAULT 0,
    "insurancePence" BIGINT NOT NULL DEFAULT 0,
    "legalFeesPence" BIGINT NOT NULL DEFAULT 0,
    "groundRentPence" BIGINT NOT NULL DEFAULT 0,
    "mortgageInterestPence" BIGINT NOT NULL DEFAULT 0,
    "otherExpensesPence" BIGINT NOT NULL DEFAULT 0,
    "isJointlyLet" BOOLEAN NOT NULL DEFAULT false,
    "rentARoomRelief" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PropertyIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PropertyIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PropertyIncome" ("agentFeesPence", "businessId", "createdAt", "groundRentPence", "id", "insurancePence", "isJointlyLet", "legalFeesPence", "mortgageInterestPence", "otherExpensesPence", "premiumPence", "propertyAddress", "propertyType", "rentARoomRelief", "rentReceivedPence", "repairsPence", "reversePremiumPence", "taxYear", "updatedAt") SELECT "agentFeesPence", "businessId", "createdAt", "groundRentPence", "id", "insurancePence", "isJointlyLet", "legalFeesPence", "mortgageInterestPence", "otherExpensesPence", "premiumPence", "propertyAddress", "propertyType", "rentARoomRelief", "rentReceivedPence", "repairsPence", "reversePremiumPence", "taxYear", "updatedAt" FROM "PropertyIncome";
DROP TABLE "PropertyIncome";
ALTER TABLE "new_PropertyIncome" RENAME TO "PropertyIncome";
CREATE INDEX "PropertyIncome_businessId_taxYear_idx" ON "PropertyIncome"("businessId", "taxYear");
CREATE INDEX "PropertyIncome_organizationId_idx" ON "PropertyIncome"("organizationId");
CREATE TABLE "new_Quotation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "clientId" TEXT,
    "quoteNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "sourceQuotationId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "tradeType" TEXT,
    "siteAddressLine1" TEXT,
    "siteAddressLine2" TEXT,
    "siteCity" TEXT,
    "sitePostcode" TEXT,
    "siteContact" TEXT,
    "startDate" DATETIME,
    "completionDate" DATETIME,
    "numWorkers" INTEGER,
    "estimatedManHours" INTEGER,
    "workingHours" TEXT,
    "scheduleNotes" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "labourMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "materialMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "overheadPctBp" INTEGER NOT NULL DEFAULT 0,
    "profitPctBp" INTEGER NOT NULL DEFAULT 0,
    "contingencyPctBp" INTEGER NOT NULL DEFAULT 0,
    "discountType" TEXT NOT NULL DEFAULT 'PERCENT',
    "discountValueBp" INTEGER NOT NULL DEFAULT 0,
    "paymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 14 days of the quotation issue date.',
    "validityDays" INTEGER NOT NULL DEFAULT 30,
    "validUntil" DATETIME,
    "summary" TEXT,
    "scopeOfWork" TEXT,
    "scheduleJson" TEXT,
    "methodStatement" TEXT,
    "riskAssessmentJson" TEXT,
    "assumptionsJson" TEXT,
    "exclusionsJson" TEXT,
    "aiWarningsJson" TEXT,
    "aiReviewedAt" DATETIME,
    "aiReviewedBy" TEXT,
    "customerAcceptedAt" DATETIME,
    "customerDeclinedAt" DATETIME,
    "customerDeclineReason" TEXT,
    "acceptanceToken" TEXT,
    "earlyStartConsent" BOOLEAN NOT NULL DEFAULT false,
    "earlyStartConsentIp" TEXT,
    "earlyStartConsentAt" DATETIME,
    "depositPercentBp" INTEGER,
    "paymentScheduleJson" TEXT,
    "specJson" TEXT,
    "labourSubtotalPence" BIGINT,
    "materialSubtotalPence" BIGINT,
    "equipmentSubtotalPence" BIGINT,
    "subcontractorSubtotalPence" BIGINT,
    "travelSubtotalPence" BIGINT,
    "disposalSubtotalPence" BIGINT,
    "otherSubtotalPence" BIGINT,
    "markupTotalPence" BIGINT,
    "overheadPence" BIGINT,
    "contingencyPence" BIGINT,
    "discountPence" BIGINT,
    "netSubtotalPence" BIGINT,
    "vatAmountPence" BIGINT,
    "grandTotalPence" BIGINT,
    "estimatedProfitPence" BIGINT,
    "estimateProfitMarginBp" INTEGER,
    "isComputed" BOOLEAN NOT NULL DEFAULT false,
    "issuedAt" DATETIME,
    "sentAt" DATETIME,
    "acceptedAt" DATETIME,
    "rejectedAt" DATETIME,
    "expiredAt" DATETIME,
    "archivedAt" DATETIME,
    "retainedUntil" DATETIME,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "updatedByUserId" TEXT,
    "assignedToId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Quotation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Quotation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Quotation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Quotation_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Quotation_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Quotation_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Quotation" ("acceptanceToken", "acceptedAt", "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "archivedAt", "assumptionsJson", "businessId", "clientId", "completionDate", "contingencyPctBp", "contingencyPence", "createdAt", "createdById", "currency", "customerAcceptedAt", "customerDeclineReason", "customerDeclinedAt", "depositPercentBp", "description", "discountPence", "discountType", "discountValueBp", "disposalSubtotalPence", "earlyStartConsent", "earlyStartConsentAt", "earlyStartConsentIp", "equipmentSubtotalPence", "estimateProfitMarginBp", "estimatedManHours", "estimatedProfitPence", "exclusionsJson", "expiredAt", "grandTotalPence", "id", "isComputed", "issuedAt", "labourMarkupBp", "labourSubtotalPence", "markupTotalPence", "materialMarkupBp", "materialSubtotalPence", "methodStatement", "netSubtotalPence", "numWorkers", "otherSubtotalPence", "overheadPctBp", "overheadPence", "paymentScheduleJson", "paymentTerms", "profitPctBp", "quoteNumber", "rejectedAt", "retainedUntil", "revision", "riskAssessmentJson", "scheduleJson", "scheduleNotes", "scopeOfWork", "sentAt", "siteAddressLine1", "siteAddressLine2", "siteCity", "siteContact", "sitePostcode", "sourceQuotationId", "specJson", "startDate", "status", "subcontractorSubtotalPence", "summary", "title", "tradeType", "travelSubtotalPence", "updatedAt", "updatedByUserId", "validUntil", "validityDays", "vatAmountPence", "vatRateBp", "workingHours") SELECT "acceptanceToken", "acceptedAt", "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "archivedAt", "assumptionsJson", "businessId", "clientId", "completionDate", "contingencyPctBp", "contingencyPence", "createdAt", "createdById", "currency", "customerAcceptedAt", "customerDeclineReason", "customerDeclinedAt", "depositPercentBp", "description", "discountPence", "discountType", "discountValueBp", "disposalSubtotalPence", "earlyStartConsent", "earlyStartConsentAt", "earlyStartConsentIp", "equipmentSubtotalPence", "estimateProfitMarginBp", "estimatedManHours", "estimatedProfitPence", "exclusionsJson", "expiredAt", "grandTotalPence", "id", "isComputed", "issuedAt", "labourMarkupBp", "labourSubtotalPence", "markupTotalPence", "materialMarkupBp", "materialSubtotalPence", "methodStatement", "netSubtotalPence", "numWorkers", "otherSubtotalPence", "overheadPctBp", "overheadPence", "paymentScheduleJson", "paymentTerms", "profitPctBp", "quoteNumber", "rejectedAt", "retainedUntil", "revision", "riskAssessmentJson", "scheduleJson", "scheduleNotes", "scopeOfWork", "sentAt", "siteAddressLine1", "siteAddressLine2", "siteCity", "siteContact", "sitePostcode", "sourceQuotationId", "specJson", "startDate", "status", "subcontractorSubtotalPence", "summary", "title", "tradeType", "travelSubtotalPence", "updatedAt", "updatedByUserId", "validUntil", "validityDays", "vatAmountPence", "vatRateBp", "workingHours" FROM "Quotation";
DROP TABLE "Quotation";
ALTER TABLE "new_Quotation" RENAME TO "Quotation";
CREATE UNIQUE INDEX "Quotation_acceptanceToken_key" ON "Quotation"("acceptanceToken");
CREATE INDEX "Quotation_businessId_status_idx" ON "Quotation"("businessId", "status");
CREATE INDEX "Quotation_businessId_createdAt_idx" ON "Quotation"("businessId", "createdAt");
CREATE INDEX "Quotation_clientId_idx" ON "Quotation"("clientId");
CREATE INDEX "Quotation_createdById_idx" ON "Quotation"("createdById");
CREATE INDEX "Quotation_organizationId_idx" ON "Quotation"("organizationId");
CREATE INDEX "Quotation_assignedToId_idx" ON "Quotation"("assignedToId");
CREATE UNIQUE INDEX "Quotation_businessId_quoteNumber_key" ON "Quotation"("businessId", "quoteNumber");
CREATE TABLE "new_Receipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "expenseId" TEXT,
    "imagePath" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "ocrStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "ocrResultJson" TEXT,
    "ocrError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Receipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Receipt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Receipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "BusinessExpense" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Receipt" ("businessId", "createdAt", "expenseId", "id", "imagePath", "mimeType", "ocrError", "ocrResultJson", "ocrStatus", "originalFilename", "sizeBytes", "updatedAt") SELECT "businessId", "createdAt", "expenseId", "id", "imagePath", "mimeType", "ocrError", "ocrResultJson", "ocrStatus", "originalFilename", "sizeBytes", "updatedAt" FROM "Receipt";
DROP TABLE "Receipt";
ALTER TABLE "new_Receipt" RENAME TO "Receipt";
CREATE INDEX "Receipt_businessId_idx" ON "Receipt"("businessId");
CREATE INDEX "Receipt_businessId_ocrStatus_idx" ON "Receipt"("businessId", "ocrStatus");
CREATE INDEX "Receipt_expenseId_idx" ON "Receipt"("expenseId");
CREATE INDEX "Receipt_businessId_createdAt_idx" ON "Receipt"("businessId", "createdAt");
CREATE INDEX "Receipt_organizationId_idx" ON "Receipt"("organizationId");
CREATE TABLE "new_RecurringInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "clientId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "isCisReverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "cisDeductionRate" INTEGER NOT NULL DEFAULT 2000,
    "frequency" TEXT NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "dayOfMonth" INTEGER,
    "startAt" DATETIME NOT NULL,
    "endAfterCount" INTEGER,
    "endAt" DATETIME,
    "generatedCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "cancelledAt" DATETIME,
    "cancelledReason" TEXT,
    "pausedAt" DATETIME,
    "nextRunAt" DATETIME NOT NULL,
    "lastRunAt" DATETIME,
    "remindDaysBefore" INTEGER NOT NULL DEFAULT 3,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecurringInvoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecurringInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecurringInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RecurringInvoice" ("businessId", "cancelledAt", "cancelledReason", "cisDeductionRate", "clientId", "createdAt", "createdById", "currency", "dayOfMonth", "description", "endAfterCount", "endAt", "frequency", "generatedCount", "id", "interval", "isCisReverseCharge", "lastRunAt", "nextRunAt", "pausedAt", "remindDaysBefore", "startAt", "status", "title", "updatedAt") SELECT "businessId", "cancelledAt", "cancelledReason", "cisDeductionRate", "clientId", "createdAt", "createdById", "currency", "dayOfMonth", "description", "endAfterCount", "endAt", "frequency", "generatedCount", "id", "interval", "isCisReverseCharge", "lastRunAt", "nextRunAt", "pausedAt", "remindDaysBefore", "startAt", "status", "title", "updatedAt" FROM "RecurringInvoice";
DROP TABLE "RecurringInvoice";
ALTER TABLE "new_RecurringInvoice" RENAME TO "RecurringInvoice";
CREATE INDEX "RecurringInvoice_businessId_status_nextRunAt_idx" ON "RecurringInvoice"("businessId", "status", "nextRunAt");
CREATE INDEX "RecurringInvoice_businessId_nextRunAt_idx" ON "RecurringInvoice"("businessId", "nextRunAt");
CREATE INDEX "RecurringInvoice_organizationId_idx" ON "RecurringInvoice"("organizationId");
CREATE TABLE "new_ReminderSchedule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "invoiceId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "intervalDays" INTEGER NOT NULL,
    "maxReminders" INTEGER NOT NULL DEFAULT 3,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "nextSendAt" DATETIME NOT NULL,
    "lastSentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ReminderSchedule_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReminderSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReminderSchedule_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ReminderSchedule" ("businessId", "createdAt", "id", "intervalDays", "invoiceId", "lastSentAt", "maxReminders", "nextSendAt", "sentCount", "status", "updatedAt") SELECT "businessId", "createdAt", "id", "intervalDays", "invoiceId", "lastSentAt", "maxReminders", "nextSendAt", "sentCount", "status", "updatedAt" FROM "ReminderSchedule";
DROP TABLE "ReminderSchedule";
ALTER TABLE "new_ReminderSchedule" RENAME TO "ReminderSchedule";
CREATE INDEX "ReminderSchedule_businessId_status_nextSendAt_idx" ON "ReminderSchedule"("businessId", "status", "nextSendAt");
CREATE INDEX "ReminderSchedule_invoiceId_idx" ON "ReminderSchedule"("invoiceId");
CREATE INDEX "ReminderSchedule_organizationId_idx" ON "ReminderSchedule"("organizationId");
CREATE TABLE "new_SavingsIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "sourceName" TEXT NOT NULL,
    "accountType" TEXT NOT NULL DEFAULT 'TAXED_UK',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "taxDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SavingsIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SavingsIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SavingsIncome" ("accountType", "businessId", "createdAt", "grossAmountPence", "id", "sourceName", "taxDeductedPence", "taxYear", "updatedAt") SELECT "accountType", "businessId", "createdAt", "grossAmountPence", "id", "sourceName", "taxDeductedPence", "taxYear", "updatedAt" FROM "SavingsIncome";
DROP TABLE "SavingsIncome";
ALTER TABLE "new_SavingsIncome" RENAME TO "SavingsIncome";
CREATE INDEX "SavingsIncome_businessId_taxYear_idx" ON "SavingsIncome"("businessId", "taxYear");
CREATE INDEX "SavingsIncome_organizationId_idx" ON "SavingsIncome"("organizationId");
CREATE TABLE "new_ShareLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "documentType" TEXT NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "token" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "lastAccessedAt" DATETIME,
    "revokedAt" DATETIME,
    "acceptedAt" DATETIME,
    "declinedAt" DATETIME,
    "declineReason" TEXT,
    "acceptedByName" TEXT,
    "acceptedByIp" TEXT,
    "acceptedByUA" TEXT,
    "signedPdfPath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShareLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShareLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShareLink_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShareLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ShareLink" ("acceptedAt", "acceptedByIp", "acceptedByName", "acceptedByUA", "businessId", "createdAt", "declineReason", "declinedAt", "documentType", "expiresAt", "id", "invoiceId", "lastAccessedAt", "quotationId", "revokedAt", "signedPdfPath", "token") SELECT "acceptedAt", "acceptedByIp", "acceptedByName", "acceptedByUA", "businessId", "createdAt", "declineReason", "declinedAt", "documentType", "expiresAt", "id", "invoiceId", "lastAccessedAt", "quotationId", "revokedAt", "signedPdfPath", "token" FROM "ShareLink";
DROP TABLE "ShareLink";
ALTER TABLE "new_ShareLink" RENAME TO "ShareLink";
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");
CREATE INDEX "ShareLink_businessId_createdAt_idx" ON "ShareLink"("businessId", "createdAt");
CREATE INDEX "ShareLink_quotationId_idx" ON "ShareLink"("quotationId");
CREATE INDEX "ShareLink_invoiceId_idx" ON "ShareLink"("invoiceId");
CREATE INDEX "ShareLink_organizationId_idx" ON "ShareLink"("organizationId");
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
    "giftAidPence" BIGINT NOT NULL DEFAULT 0,
    "taxAlreadyPaidPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TaxAdjustment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TaxAdjustment" ("businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt") SELECT "businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt" FROM "TaxAdjustment";
DROP TABLE "TaxAdjustment";
ALTER TABLE "new_TaxAdjustment" RENAME TO "TaxAdjustment";
CREATE INDEX "TaxAdjustment_businessId_taxYear_idx" ON "TaxAdjustment"("businessId", "taxYear");
CREATE INDEX "TaxAdjustment_organizationId_idx" ON "TaxAdjustment"("organizationId");
CREATE UNIQUE INDEX "TaxAdjustment_businessId_taxYear_key" ON "TaxAdjustment"("businessId", "taxYear");
CREATE TABLE "new_TaxQuarter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "deadline" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxQuarter_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TaxQuarter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TaxQuarter" ("businessId", "createdAt", "deadline", "endDate", "id", "quarter", "startDate", "status", "taxYear", "updatedAt") SELECT "businessId", "createdAt", "deadline", "endDate", "id", "quarter", "startDate", "status", "taxYear", "updatedAt" FROM "TaxQuarter";
DROP TABLE "TaxQuarter";
ALTER TABLE "new_TaxQuarter" RENAME TO "TaxQuarter";
CREATE INDEX "TaxQuarter_businessId_taxYear_idx" ON "TaxQuarter"("businessId", "taxYear");
CREATE INDEX "TaxQuarter_organizationId_idx" ON "TaxQuarter"("organizationId");
CREATE UNIQUE INDEX "TaxQuarter_businessId_taxYear_quarter_key" ON "TaxQuarter"("businessId", "taxYear", "quarter");
CREATE TABLE "new_Team" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "organizationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME,
    CONSTRAINT "Team_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Team" ("createdAt", "id", "memberCount", "name", "organizationId", "updatedAt") SELECT "createdAt", "id", "memberCount", "name", "organizationId", "updatedAt" FROM "Team";
DROP TABLE "Team";
ALTER TABLE "new_Team" RENAME TO "Team";
CREATE INDEX "Team_organizationId_idx" ON "Team"("organizationId");
CREATE TABLE "new_TeamMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "membershipKey" TEXT,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" DATETIME,
    CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TeamMember" ("createdAt", "id", "membershipKey", "teamId", "userId") SELECT "createdAt", "id", "membershipKey", "teamId", "userId" FROM "TeamMember";
DROP TABLE "TeamMember";
ALTER TABLE "new_TeamMember" RENAME TO "TeamMember";
CREATE UNIQUE INDEX "TeamMember_membershipKey_key" ON "TeamMember"("membershipKey");
CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");
CREATE INDEX "TeamMember_userId_idx" ON "TeamMember"("userId");
CREATE TABLE "new_Template" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Template_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Template_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Template" ("businessId", "content", "createdAt", "id", "isDefault", "kind", "name", "updatedAt") SELECT "businessId", "content", "createdAt", "id", "isDefault", "kind", "name", "updatedAt" FROM "Template";
DROP TABLE "Template";
ALTER TABLE "new_Template" RENAME TO "Template";
CREATE INDEX "Template_businessId_kind_idx" ON "Template"("businessId", "kind");
CREATE INDEX "Template_organizationId_idx" ON "Template"("organizationId");
CREATE UNIQUE INDEX "Template_businessId_kind_name_key" ON "Template"("businessId", "kind", "name");
CREATE TABLE "new_VatComputation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "totalSalesPence" BIGINT NOT NULL DEFAULT 0,
    "totalPurchasesPence" BIGINT NOT NULL DEFAULT 0,
    "vatDuePence" BIGINT NOT NULL DEFAULT 0,
    "vatReclaimedPence" BIGINT NOT NULL DEFAULT 0,
    "netVatDuePence" BIGINT NOT NULL DEFAULT 0,
    "salesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "purchasesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VatComputation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VatComputation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_VatComputation" ("businessId", "computedAt", "id", "netVatDuePence", "periodEnd", "periodStart", "purchasesBreakdownJson", "salesBreakdownJson", "totalPurchasesPence", "totalSalesPence", "vatDuePence", "vatReclaimedPence") SELECT "businessId", "computedAt", "id", "netVatDuePence", "periodEnd", "periodStart", "purchasesBreakdownJson", "salesBreakdownJson", "totalPurchasesPence", "totalSalesPence", "vatDuePence", "vatReclaimedPence" FROM "VatComputation";
DROP TABLE "VatComputation";
ALTER TABLE "new_VatComputation" RENAME TO "VatComputation";
CREATE INDEX "VatComputation_businessId_idx" ON "VatComputation"("businessId");
CREATE INDEX "VatComputation_businessId_periodStart_periodEnd_idx" ON "VatComputation"("businessId", "periodStart", "periodEnd");
CREATE INDEX "VatComputation_organizationId_idx" ON "VatComputation"("organizationId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_organizationId_idx" ON "Notification"("organizationId");
