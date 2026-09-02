-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN "googleEventId" TEXT;
ALTER TABLE "CalendarEvent" ADD COLUMN "syncedAt" DATETIME;

-- AlterTable
ALTER TABLE "ShareLink" ADD COLUMN "signedPdfPath" TEXT;

-- CreateTable
CREATE TABLE "TaxAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "employmentIncomePence" INTEGER NOT NULL DEFAULT 0,
    "savingsIncomePence" INTEGER NOT NULL DEFAULT 0,
    "dividendsIncomePence" INTEGER NOT NULL DEFAULT 0,
    "propertyIncomePence" INTEGER NOT NULL DEFAULT 0,
    "pensionContributionsPence" INTEGER NOT NULL DEFAULT 0,
    "marriageAllowancePence" INTEGER NOT NULL DEFAULT 0,
    "studentLoanPence" INTEGER NOT NULL DEFAULT 0,
    "giftAidPence" INTEGER NOT NULL DEFAULT 0,
    "taxAlreadyPaidPence" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MileageLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "distanceMiles" REAL NOT NULL,
    "ratePerMilePence" INTEGER NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "vehicleType" TEXT NOT NULL DEFAULT 'car',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MileageLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JobCosting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNING',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JobCosting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobCosting_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "JobCosting_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JobCostEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JobCostEntry_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "Receipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "BusinessExpense" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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

If you have any questions, please do not hesitate to contact us.

Kind regards,
{BUSINESS_NAME}

Site photos are attached separately where available.',
    "recurringInvoiceRemindDays" INTEGER NOT NULL DEFAULT 3,
    "reminderConfigJson" TEXT,
    "mileageRateConfig" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BusinessSettings" ("accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp") SELECT "accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE TABLE "new_Quotation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Quotation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Quotation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Quotation_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Quotation" ("acceptanceToken", "acceptedAt", "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "archivedAt", "assumptionsJson", "businessId", "clientId", "completionDate", "contingencyPctBp", "contingencyPence", "createdAt", "createdById", "currency", "customerAcceptedAt", "customerDeclineReason", "customerDeclinedAt", "description", "discountPence", "discountType", "discountValueBp", "disposalSubtotalPence", "equipmentSubtotalPence", "estimateProfitMarginBp", "estimatedManHours", "estimatedProfitPence", "exclusionsJson", "expiredAt", "grandTotalPence", "id", "isComputed", "issuedAt", "labourMarkupBp", "labourSubtotalPence", "markupTotalPence", "materialMarkupBp", "materialSubtotalPence", "methodStatement", "netSubtotalPence", "numWorkers", "otherSubtotalPence", "overheadPctBp", "overheadPence", "paymentTerms", "profitPctBp", "quoteNumber", "rejectedAt", "retainedUntil", "revision", "riskAssessmentJson", "scheduleJson", "scheduleNotes", "scopeOfWork", "sentAt", "siteAddressLine1", "siteAddressLine2", "siteCity", "siteContact", "sitePostcode", "sourceQuotationId", "specJson", "startDate", "status", "subcontractorSubtotalPence", "summary", "title", "tradeType", "travelSubtotalPence", "updatedAt", "updatedByUserId", "validUntil", "validityDays", "vatAmountPence", "vatRateBp", "workingHours") SELECT "acceptanceToken", "acceptedAt", "aiReviewedAt", "aiReviewedBy", "aiWarningsJson", "archivedAt", "assumptionsJson", "businessId", "clientId", "completionDate", "contingencyPctBp", "contingencyPence", "createdAt", "createdById", "currency", "customerAcceptedAt", "customerDeclineReason", "customerDeclinedAt", "description", "discountPence", "discountType", "discountValueBp", "disposalSubtotalPence", "equipmentSubtotalPence", "estimateProfitMarginBp", "estimatedManHours", "estimatedProfitPence", "exclusionsJson", "expiredAt", "grandTotalPence", "id", "isComputed", "issuedAt", "labourMarkupBp", "labourSubtotalPence", "markupTotalPence", "materialMarkupBp", "materialSubtotalPence", "methodStatement", "netSubtotalPence", "numWorkers", "otherSubtotalPence", "overheadPctBp", "overheadPence", "paymentTerms", "profitPctBp", "quoteNumber", "rejectedAt", "retainedUntil", "revision", "riskAssessmentJson", "scheduleJson", "scheduleNotes", "scopeOfWork", "sentAt", "siteAddressLine1", "siteAddressLine2", "siteCity", "siteContact", "sitePostcode", "sourceQuotationId", "specJson", "startDate", "status", "subcontractorSubtotalPence", "summary", "title", "tradeType", "travelSubtotalPence", "updatedAt", "updatedByUserId", "validUntil", "validityDays", "vatAmountPence", "vatRateBp", "workingHours" FROM "Quotation";
DROP TABLE "Quotation";
ALTER TABLE "new_Quotation" RENAME TO "Quotation";
CREATE UNIQUE INDEX "Quotation_acceptanceToken_key" ON "Quotation"("acceptanceToken");
CREATE INDEX "Quotation_businessId_status_idx" ON "Quotation"("businessId", "status");
CREATE INDEX "Quotation_businessId_createdAt_idx" ON "Quotation"("businessId", "createdAt");
CREATE INDEX "Quotation_clientId_idx" ON "Quotation"("clientId");
CREATE INDEX "Quotation_createdById_idx" ON "Quotation"("createdById");
CREATE UNIQUE INDEX "Quotation_businessId_quoteNumber_key" ON "Quotation"("businessId", "quoteNumber");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "TaxAdjustment_businessId_taxYear_idx" ON "TaxAdjustment"("businessId", "taxYear");

-- CreateIndex
CREATE UNIQUE INDEX "TaxAdjustment_businessId_taxYear_key" ON "TaxAdjustment"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "MileageLog_businessId_date_idx" ON "MileageLog"("businessId", "date");

-- CreateIndex
CREATE INDEX "MileageLog_businessId_createdAt_idx" ON "MileageLog"("businessId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "JobCosting_quotationId_key" ON "JobCosting"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "JobCosting_invoiceId_key" ON "JobCosting"("invoiceId");

-- CreateIndex
CREATE INDEX "JobCosting_businessId_status_idx" ON "JobCosting"("businessId", "status");

-- CreateIndex
CREATE INDEX "JobCosting_businessId_createdAt_idx" ON "JobCosting"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "JobCostEntry_jobId_date_idx" ON "JobCostEntry"("jobId", "date");

-- CreateIndex
CREATE INDEX "Receipt_businessId_idx" ON "Receipt"("businessId");

-- CreateIndex
CREATE INDEX "Receipt_businessId_ocrStatus_idx" ON "Receipt"("businessId", "ocrStatus");

-- CreateIndex
CREATE INDEX "Receipt_expenseId_idx" ON "Receipt"("expenseId");

-- CreateIndex
CREATE INDEX "Receipt_businessId_createdAt_idx" ON "Receipt"("businessId", "createdAt");
