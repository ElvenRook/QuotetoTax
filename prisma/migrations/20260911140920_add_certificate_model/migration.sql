-- CreateTable
CREATE TABLE "Certificate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "quotationId" TEXT,
    "certificateType" TEXT NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "customLabel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source" TEXT NOT NULL DEFAULT 'GENERATED',
    "inspectionDate" DATETIME NOT NULL,
    "validUntil" DATETIME,
    "propertyAddressLine1" TEXT,
    "propertyAddressLine2" TEXT,
    "propertyCity" TEXT,
    "propertyPostcode" TEXT,
    "dataJson" TEXT NOT NULL DEFAULT '{}',
    "engineerName" TEXT,
    "engineerSignature" TEXT,
    "engineerSignedAt" DATETIME,
    "engineerRegNumber" TEXT,
    "engineerIdCardNumber" TEXT,
    "pdfPath" TEXT,
    "originalFileName" TEXT,
    "mimeType" TEXT,
    "fileSizeBytes" INTEGER,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Certificate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Certificate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Certificate_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Certificate_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "poSeq" INTEGER NOT NULL DEFAULT 0,
    "certSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Business_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Business" ("addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "creditNoteSeq", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "organizationId", "ownerId", "paymentSeq", "phone", "poSeq", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website") SELECT "addressLine1", "addressLine2", "city", "contactName", "county", "createdAt", "creditNoteSeq", "deletedAt", "email", "id", "invoiceSeq", "logoData", "logoMimeType", "logoSizeBytes", "name", "organizationId", "ownerId", "paymentSeq", "phone", "poSeq", "postcode", "quoteSeq", "registrationNo", "slug", "updatedAt", "vatNumber", "website" FROM "Business";
DROP TABLE "Business";
ALTER TABLE "new_Business" RENAME TO "Business";
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");
CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");
CREATE INDEX "Business_organizationId_idx" ON "Business"("organizationId");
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
    "poNumberFormat" TEXT NOT NULL DEFAULT 'PO-{SEQ:5}-{YYYY}',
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
    "stripeAccountId" TEXT,
    "stripeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripeOnboardingStatus" TEXT,
    "stripeChargesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripePayoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripeDashboardType" TEXT,
    "stripeAccountType" TEXT,
    "stripePlatformFeeBp" INTEGER NOT NULL DEFAULT 0,
    "bankPaymentReference" TEXT,
    "gasSafeRegistrationNumber" TEXT,
    "niceicRegistrationNumber" TEXT,
    "ecaRegistrationNumber" TEXT,
    "competentPersonSchemeId" TEXT,
    "defaultCertReminderDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_BusinessSettings" ("accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankPaymentReference", "bankSortCode", "businessDescription", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "dateOfBirth", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "nin", "organizationId", "paymentTerms", "poNumberFormat", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "stripeAccountId", "stripeAccountType", "stripeChargesEnabled", "stripeDashboardType", "stripeEnabled", "stripeOnboardingStatus", "stripePayoutsEnabled", "stripePlatformFeeBp", "updatedAt", "utrNumber", "validityDays", "vatNumber", "vatRateBp") SELECT "accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankPaymentReference", "bankSortCode", "businessDescription", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "dateOfBirth", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "nin", "organizationId", "paymentTerms", "poNumberFormat", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "stripeAccountId", "stripeAccountType", "stripeChargesEnabled", "stripeDashboardType", "stripeEnabled", "stripeOnboardingStatus", "stripePayoutsEnabled", "stripePlatformFeeBp", "updatedAt", "utrNumber", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE INDEX "BusinessSettings_organizationId_idx" ON "BusinessSettings"("organizationId");
CREATE TABLE "new_ShareLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "documentType" TEXT NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "certificateId" TEXT,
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
    CONSTRAINT "ShareLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShareLink_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "Certificate" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ShareLink" ("acceptedAt", "acceptedByIp", "acceptedByName", "acceptedByUA", "businessId", "createdAt", "declineReason", "declinedAt", "documentType", "expiresAt", "id", "invoiceId", "lastAccessedAt", "organizationId", "quotationId", "revokedAt", "signedPdfPath", "token") SELECT "acceptedAt", "acceptedByIp", "acceptedByName", "acceptedByUA", "businessId", "createdAt", "declineReason", "declinedAt", "documentType", "expiresAt", "id", "invoiceId", "lastAccessedAt", "organizationId", "quotationId", "revokedAt", "signedPdfPath", "token" FROM "ShareLink";
DROP TABLE "ShareLink";
ALTER TABLE "new_ShareLink" RENAME TO "ShareLink";
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");
CREATE INDEX "ShareLink_businessId_createdAt_idx" ON "ShareLink"("businessId", "createdAt");
CREATE INDEX "ShareLink_quotationId_idx" ON "ShareLink"("quotationId");
CREATE INDEX "ShareLink_invoiceId_idx" ON "ShareLink"("invoiceId");
CREATE INDEX "ShareLink_organizationId_idx" ON "ShareLink"("organizationId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Certificate_businessId_certificateType_idx" ON "Certificate"("businessId", "certificateType");

-- CreateIndex
CREATE INDEX "Certificate_businessId_validUntil_idx" ON "Certificate"("businessId", "validUntil");

-- CreateIndex
CREATE INDEX "Certificate_clientId_idx" ON "Certificate"("clientId");

-- CreateIndex
CREATE INDEX "Certificate_businessId_status_idx" ON "Certificate"("businessId", "status");

-- CreateIndex
CREATE INDEX "Certificate_organizationId_idx" ON "Certificate"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_businessId_certificateNumber_key" ON "Certificate"("businessId", "certificateNumber");
