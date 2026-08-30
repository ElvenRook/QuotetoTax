-- CreateTable
CREATE TABLE "HmrcExpenseCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TaxQuarter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxYear" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "deadline" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TaxQuarter_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BusinessExpense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "taxQuarterId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "receiptPath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BusinessExpense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessExpense_taxQuarterId_fkey" FOREIGN KEY ("taxQuarterId") REFERENCES "TaxQuarter" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BusinessExpense_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LineItemCategoryMapping" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
    "lineItemCategoryId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LineItemCategoryMapping_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LineItemCategoryMapping_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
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
INSERT INTO "new_BusinessSettings" ("aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "recurringInvoiceRemindDays", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp") SELECT "aiPrivacyMode", "bankAccountName", "bankAccountNumber", "bankName", "bankSortCode", "businessHours", "businessId", "createdAt", "creditNoteNumberFormat", "currency", "defaultContingencyPctBp", "defaultDiscountType", "defaultDiscountValueBp", "defaultEmailMessage", "defaultEmailSubject", "defaultInvoicePaymentDays", "defaultInvoicePaymentTerms", "defaultLabourMarkupBp", "defaultLabourRatePence", "defaultMaterialMarkupBp", "defaultOverheadPctBp", "defaultProfitPctBp", "defaultTermsAndConditions", "id", "invoiceNumberFormat", "isVatRegistered", "paymentTerms", "quoteNumberFormat", "recurringInvoiceRemindDays", "statutoryInterestBaseRateBp", "updatedAt", "validityDays", "vatNumber", "vatRateBp" FROM "BusinessSettings";
DROP TABLE "BusinessSettings";
ALTER TABLE "new_BusinessSettings" RENAME TO "BusinessSettings";
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "HmrcExpenseCategory_name_key" ON "HmrcExpenseCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "HmrcExpenseCategory_code_key" ON "HmrcExpenseCategory"("code");

-- CreateIndex
CREATE INDEX "TaxQuarter_businessId_taxYear_idx" ON "TaxQuarter"("businessId", "taxYear");

-- CreateIndex
CREATE UNIQUE INDEX "TaxQuarter_businessId_taxYear_quarter_key" ON "TaxQuarter"("businessId", "taxYear", "quarter");

-- CreateIndex
CREATE INDEX "BusinessExpense_businessId_taxQuarterId_idx" ON "BusinessExpense"("businessId", "taxQuarterId");

-- CreateIndex
CREATE INDEX "BusinessExpense_businessId_date_idx" ON "BusinessExpense"("businessId", "date");

-- CreateIndex
CREATE INDEX "LineItemCategoryMapping_businessId_idx" ON "LineItemCategoryMapping"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "LineItemCategoryMapping_businessId_lineItemCategoryId_key" ON "LineItemCategoryMapping"("businessId", "lineItemCategoryId");
