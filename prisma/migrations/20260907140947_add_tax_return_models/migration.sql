/*
  Warnings:

  - You are about to alter the column `dividendsIncomePence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `employmentIncomePence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `giftAidPence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `marriageAllowancePence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `pensionContributionsPence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `propertyIncomePence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `savingsIncomePence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `studentLoanPence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - You are about to alter the column `taxAlreadyPaidPence` on the `TaxAdjustment` table. The data in that column could be lost. The data in that column will be cast from `Int` to `BigInt`.
  - Made the column `businessId` on table `InvoicePayment` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Account" ADD COLUMN "issuer" TEXT;

-- AlterTable
ALTER TABLE "MileageLog" ADD COLUMN "distanceSource" TEXT;
ALTER TABLE "MileageLog" ADD COLUMN "fromPostcode" TEXT;
ALTER TABLE "MileageLog" ADD COLUMN "toPostcode" TEXT;

-- CreateTable
CREATE TABLE "EmploymentIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "EmploymentIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SavingsIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "sourceName" TEXT NOT NULL,
    "accountType" TEXT NOT NULL DEFAULT 'TAXED_UK',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "taxDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SavingsIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DividendIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "companyName" TEXT NOT NULL,
    "shareClass" TEXT,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "taxCreditPence" BIGINT NOT NULL DEFAULT 0,
    "paymentDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DividendIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PropertyIncome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "PropertyIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PensionContribution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "schemeType" TEXT NOT NULL DEFAULT 'RELIEF_AT_SOURCE',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "isOneOff" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PensionContribution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GiftAidDonation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "charityName" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "donationDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GiftAidDonation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CapitalGain" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "CapitalGain_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CapitalAllowanceClaim" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "assetName" TEXT NOT NULL,
    "allowanceType" TEXT NOT NULL DEFAULT 'AIA',
    "originalCostPence" BIGINT NOT NULL DEFAULT 0,
    "poolValuePence" BIGINT NOT NULL DEFAULT 0,
    "claimAmountPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CapitalAllowanceClaim_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "purchaseDate" DATETIME,
    "purchaseCostPence" BIGINT NOT NULL,
    "depreciationMethod" TEXT NOT NULL DEFAULT 'STRAIGHT_LINE',
    "usefulLifeMonths" INTEGER NOT NULL DEFAULT 60,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Asset_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JobAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "assignedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" DATETIME,
    CONSTRAINT "JobAsset_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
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
    CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BusinessSettings" ("accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "paymentTerms", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp") SELECT "accountingMethod", "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultCalloutRatePence", "defaultContingencyPctBp", "defaultDayRatePence", "defaultDepositPercentBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "defaultVariationClause", "id", "includeCancellationNotice", "invoiceNumberFormat", "isVatRegistered", "mileageRateConfig", "paymentTerms", "priceFixPeriodDays", "priceFluctuationThresholdBp", "quoteNumberFormat", "recurringInvoiceRemindDays", "reminderConfigJson", "requireDeposit", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
CREATE TABLE "new_InvoicePayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "paymentRef" TEXT,
    "method" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_InvoicePayment" ("amountPence", "businessId", "createdAt", "id", "invoiceId", "method", "notes", "paymentRef", "receivedAt", "recordedById", "reference") SELECT "amountPence", "businessId", "createdAt", "id", "invoiceId", "method", "notes", "paymentRef", "receivedAt", "recordedById", "reference" FROM "InvoicePayment";
DROP TABLE "InvoicePayment";
ALTER TABLE "new_InvoicePayment" RENAME TO "InvoicePayment";
CREATE INDEX "InvoicePayment_businessId_idx" ON "InvoicePayment"("businessId");
CREATE INDEX "InvoicePayment_invoiceId_receivedAt_idx" ON "InvoicePayment"("invoiceId", "receivedAt");
CREATE INDEX "InvoicePayment_recordedById_idx" ON "InvoicePayment"("recordedById");
CREATE INDEX "InvoicePayment_paymentRef_idx" ON "InvoicePayment"("paymentRef");
CREATE TABLE "new_JobCostEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT,
    "notes" TEXT,
    "assetId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JobCostEntry_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobCostEntry_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_JobCostEntry" ("amountPence", "category", "createdAt", "date", "description", "id", "jobId", "notes", "type", "updatedAt") SELECT "amountPence", "category", "createdAt", "date", "description", "id", "jobId", "notes", "type", "updatedAt" FROM "JobCostEntry";
DROP TABLE "JobCostEntry";
ALTER TABLE "new_JobCostEntry" RENAME TO "JobCostEntry";
CREATE INDEX "JobCostEntry_jobId_date_idx" ON "JobCostEntry"("jobId", "date");
CREATE TABLE "new_TaxAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "TaxAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TaxAdjustment" ("businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt") SELECT "businessId", "createdAt", "dividendsIncomePence", "employmentIncomePence", "giftAidPence", "id", "marriageAllowancePence", "pensionContributionsPence", "propertyIncomePence", "savingsIncomePence", "studentLoanPence", "taxAlreadyPaidPence", "taxYear", "updatedAt" FROM "TaxAdjustment";
DROP TABLE "TaxAdjustment";
ALTER TABLE "new_TaxAdjustment" RENAME TO "TaxAdjustment";
CREATE INDEX "TaxAdjustment_businessId_taxYear_idx" ON "TaxAdjustment"("businessId", "taxYear");
CREATE UNIQUE INDEX "TaxAdjustment_businessId_taxYear_key" ON "TaxAdjustment"("businessId", "taxYear");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "EmploymentIncome_businessId_taxYear_idx" ON "EmploymentIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "SavingsIncome_businessId_taxYear_idx" ON "SavingsIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "DividendIncome_businessId_taxYear_idx" ON "DividendIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "PropertyIncome_businessId_taxYear_idx" ON "PropertyIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "PensionContribution_businessId_taxYear_idx" ON "PensionContribution"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "GiftAidDonation_businessId_taxYear_idx" ON "GiftAidDonation"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "CapitalGain_businessId_taxYear_idx" ON "CapitalGain"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "CapitalAllowanceClaim_businessId_taxYear_idx" ON "CapitalAllowanceClaim"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "Asset_businessId_status_idx" ON "Asset"("businessId", "status");

-- CreateIndex
CREATE INDEX "JobAsset_jobId_idx" ON "JobAsset"("jobId");

-- CreateIndex
CREATE INDEX "JobAsset_assetId_idx" ON "JobAsset"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "JobAsset_jobId_assetId_key" ON "JobAsset"("jobId", "assetId");
