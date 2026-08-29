/*
  Warnings:

  - You are about to drop the column `bankDetailsJson` on the `BusinessSettings` table. All the data in the column will be lost.

*/
-- CreateTable
CREATE TABLE "RecurringInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "clientId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "isCisReverseCharge" BOOLEAN NOT NULL DEFAULT false,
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
    CONSTRAINT "RecurringInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecurringInvoiceLineItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recurringInvoiceId" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT,
    "labourHours" REAL,
    "labourRatePencePerHour" BIGINT,
    "markupBp" INTEGER,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "attributesJson" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecurringInvoiceLineItem_recurringInvoiceId_fkey" FOREIGN KEY ("recurringInvoiceId") REFERENCES "RecurringInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Attachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "Attachment_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Attachment" ("businessId", "contentType", "createdAt", "data", "filename", "id", "kind", "quotationId", "sha256", "sizeBytes") SELECT "businessId", "contentType", "createdAt", "data", "filename", "id", "kind", "quotationId", "sha256", "sizeBytes" FROM "Attachment";
DROP TABLE "Attachment";
ALTER TABLE "new_Attachment" RENAME TO "Attachment";
CREATE INDEX "Attachment_businessId_kind_idx" ON "Attachment"("businessId", "kind");
CREATE INDEX "Attachment_quotationId_idx" ON "Attachment"("quotationId");
CREATE TABLE "new_AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT,
    "userId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "recurringInvoiceId" TEXT,
    "action" TEXT NOT NULL,
    "metadataJson" TEXT,
    "ip" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditEvent_recurringInvoiceId_fkey" FOREIGN KEY ("recurringInvoiceId") REFERENCES "RecurringInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AuditEvent" ("action", "businessId", "createdAt", "id", "invoiceId", "ip", "metadataJson", "quotationId", "userId") SELECT "action", "businessId", "createdAt", "id", "invoiceId", "ip", "metadataJson", "quotationId", "userId" FROM "AuditEvent";
DROP TABLE "AuditEvent";
ALTER TABLE "new_AuditEvent" RENAME TO "AuditEvent";
CREATE INDEX "AuditEvent_businessId_createdAt_idx" ON "AuditEvent"("businessId", "createdAt");
CREATE INDEX "AuditEvent_quotationId_idx" ON "AuditEvent"("quotationId");
CREATE INDEX "AuditEvent_invoiceId_idx" ON "AuditEvent"("invoiceId");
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
    "invoiceSeq" INTEGER NOT NULL DEFAULT 0,
    "creditNoteSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Business" ("addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "phone", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website") SELECT "addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "ownerId", "phone", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website" FROM "Business";
DROP TABLE "Business";
ALTER TABLE "new_Business" RENAME TO "Business";
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
CREATE UNIQUE INDEX "Business_ownerId_key" ON "Business"("ownerId");
CREATE TABLE "new_BusinessSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    "bankAccountName" TEXT,
    "bankSortCode" TEXT,
    "bankAccountNumber" TEXT,
    "bankName" TEXT,
    "quoteNumberFormat" TEXT NOT NULL DEFAULT 'QT-{SEQ:5}-{YYYY}',
    "businessHours" TEXT,
    "defaultEmailSubject" TEXT NOT NULL DEFAULT 'Your quotation {QUOTE_NUMBER}',
    "defaultEmailMessage" TEXT NOT NULL DEFAULT 'Dear {CLIENT_NAME},

Please find attached our quotation {QUOTE_NUMBER} for your consideration.

If you have any questions, please do not hesitate to contact us.

Kind regards,
{BUSINESS_NAME}

Site photos are attached separately where available.',
    "recurringInvoiceRemindDays" INTEGER NOT NULL DEFAULT 3,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BusinessSettings" ("aiPrivacyMode", "businessHours", "businessId", "createdAt", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp") SELECT "aiPrivacyMode", "businessHours", "businessId", "createdAt", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE TABLE "new_Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_creditNoteOfId_fkey" FOREIGN KEY ("creditNoteOfId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_generatedFromRecurringId_fkey" FOREIGN KEY ("generatedFromRecurringId") REFERENCES "RecurringInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Invoice" ("aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "billToAddressLine1", "billToAddressLine2", "billToCity", "billToCompanyName", "billToCounty", "billToEmail", "billToName", "billToPhone", "billToPostcode", "businessId", "cisVatWouldHaveBeenPence", "clientId", "clientIsBusiness", "createdAt", "createdById", "currency", "description", "dueAt", "grandTotalPence", "id", "invoiceNumber", "isCisReverseCharge", "isComputed", "isVatRegistered", "issuedAt", "netSubtotalPence", "paidAt", "paymentDueDays", "paymentTerms", "retainedUntil", "revision", "sentAt", "sourceQuotationId", "status", "statutoryInterestBaseRateBp", "title", "updatedAt", "updatedByUserId", "vatAmountPence", "vatNumber", "vatRateBp", "voidReason", "voidedAt") SELECT "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "billToAddressLine1", "billToAddressLine2", "billToCity", "billToCompanyName", "billToCounty", "billToEmail", "billToName", "billToPhone", "billToPostcode", "businessId", "cisVatWouldHaveBeenPence", "clientId", "clientIsBusiness", "createdAt", "createdById", "currency", "description", "dueAt", "grandTotalPence", "id", "invoiceNumber", "isCisReverseCharge", "isComputed", "isVatRegistered", "issuedAt", "netSubtotalPence", "paidAt", "paymentDueDays", "paymentTerms", "retainedUntil", "revision", "sentAt", "sourceQuotationId", "status", "statutoryInterestBaseRateBp", "title", "updatedAt", "updatedByUserId", "vatAmountPence", "vatNumber", "vatRateBp", "voidReason", "voidedAt" FROM "Invoice";
DROP TABLE "Invoice";
ALTER TABLE "new_Invoice" RENAME TO "Invoice";
CREATE INDEX "Invoice_businessId_status_idx" ON "Invoice"("businessId", "status");
CREATE INDEX "Invoice_businessId_createdAt_idx" ON "Invoice"("businessId", "createdAt");
CREATE INDEX "Invoice_businessId_type_idx" ON "Invoice"("businessId", "type");
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");
CREATE INDEX "Invoice_creditNoteOfId_idx" ON "Invoice"("creditNoteOfId");
CREATE UNIQUE INDEX "Invoice_businessId_invoiceNumber_key" ON "Invoice"("businessId", "invoiceNumber");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "RecurringInvoice_businessId_status_nextRunAt_idx" ON "RecurringInvoice"("businessId", "status", "nextRunAt");

-- CreateIndex
CREATE INDEX "RecurringInvoice_businessId_nextRunAt_idx" ON "RecurringInvoice"("businessId", "nextRunAt");
