-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'SENT', 'PARTIAL', 'PAID', 'OVERDUE', 'VOID', 'ISSUED');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('INVOICE', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "ShareDocumentType" AS ENUM ('QUOTATION', 'INVOICE', 'CREDIT_NOTE', 'CERTIFICATE');

-- CreateEnum
CREATE TYPE "LineItemCategory" AS ENUM ('LABOUR', 'MATERIAL', 'EQUIPMENT', 'SUBCONTRACTOR', 'TRAVEL', 'DISPOSAL', 'OTHER', 'MILEAGE', 'CAPITAL_ALLOWANCES');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'DELIVERED', 'OPENED', 'BOUNCED', 'FAILED');

-- CreateEnum
CREATE TYPE "CalendarEventStatus" AS ENUM ('SCHEDULED', 'EN_ROUTE', 'ON_SITE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AiGenerationStatus" AS ENUM ('SUCCESS', 'VALIDATION_ERROR', 'MODEL_ERROR', 'CLIENT_ERROR');

-- CreateEnum
CREATE TYPE "AiGenerationType" AS ENUM ('GENERATE_QUOTE', 'SUGGEST_LINE_ITEMS', 'IMPROVE_DESCRIPTION', 'DRAFT_SCOPE', 'DRAFT_SCHEDULE', 'DRAFT_METHOD_STATEMENT', 'DRAFT_RISK_ASSESSMENT', 'DRAFT_SPEC', 'DRAFT_INVOICE', 'DRAFT_CHASER', 'SUMMARIZE_RECEIVABLES', 'DETECT_FLOOR_PLAN', 'GENERATE_TRADE_ITEMS');

-- CreateEnum
CREATE TYPE "TemplateKind" AS ENUM ('EMAIL_SUBJECT', 'EMAIL_BODY', 'QUOTATION_T_AND_C');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('QUOTATION_PDF', 'LOGO', 'QUOTATION_PHOTO');

-- CreateEnum
CREATE TYPE "FloorPlanStatus" AS ENUM ('UPLOADING', 'CALIBRATING', 'DETECTING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RecurringFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUALLY');

-- CreateEnum
CREATE TYPE "RecurringInvoiceStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaxQuarterStatus" AS ENUM ('OPEN', 'CURRENT', 'CLOSED', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PLANNING', 'IN_PROGRESS', 'COMPLETED', 'INVOICED');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('ACTIVE', 'RETIRED', 'DISPOSED');

-- CreateEnum
CREATE TYPE "DepreciationMethod" AS ENUM ('STRAIGHT_LINE', 'REDUCING_BALANCE');

-- CreateEnum
CREATE TYPE "SavingsAccountType" AS ENUM ('TAXED_UK', 'UNTAXED_UK', 'UNTAXED_FOREIGN');

-- CreateEnum
CREATE TYPE "PropertyType" AS ENUM ('FHL', 'OTHER_UK', 'FOREIGN');

-- CreateEnum
CREATE TYPE "PensionSchemeType" AS ENUM ('RELIEF_AT_SOURCE', 'NET_PAY', 'RETIREMENT_ANNUITY', 'OVERSEAS');

-- CreateEnum
CREATE TYPE "CapitalGainCategory" AS ENUM ('RESIDENTIAL', 'OTHER', 'LISTED_SHARES', 'UNLISTED_SHARES', 'CRYPTO');

-- CreateEnum
CREATE TYPE "CapitalAllowanceType" AS ENUM ('AIA', 'WDA_18', 'WDA_6', 'ZERO_EMISSION_VEHICLE', 'ZERO_EMISSION_CAR', 'STRUCTURES', 'FIRST_YEAR');

-- CreateEnum
CREATE TYPE "SmsStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "CertificateType" AS ENUM ('CP12', 'CP14', 'BOILER_INSTALL', 'BOILER_SERVICE', 'COMMERCIAL_GAS', 'OIL_INSTALL', 'OIL_SERVICE', 'OIL_LANDLORD', 'OIL_WARNING', 'EICR', 'EIC', 'MINOR_WORKS', 'PAT', 'DANGER_NOTICE', 'EV_CHARGER', 'SOLAR_PV', 'FIRE_ALARM', 'EMERGENCY_LIGHT', 'FIRE_RISK', 'LEGIONELLA', 'RISK_ASSESSMENT', 'METHOD_STATEMENT', 'ASBESTOS', 'PASMA', 'IPAF', 'CSCS', 'WATER_REGS', 'F_GAS', 'MCS', 'EPC', 'UPLOAD');

-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('DRAFT', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CertificateSource" AS ENUM ('GENERATED', 'UPLOADED');

-- CreateEnum
CREATE TYPE "PoStatus" AS ENUM ('DRAFT', 'APPROVED', 'SENT', 'RECEIVED', 'BILLED', 'CANCELLED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false,
    "twoFactorGracePeriodEndsAt" TIMESTAMP(3),
    "notificationPreferences" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "activeOrganizationId" TEXT,
    "activeTeamId" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "issuer" TEXT,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "twoFactor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "twoFactor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "teamId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviterId" TEXT NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "membershipKey" TEXT,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" TIMESTAMP(3),

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMemberPermission" (
    "id" TEXT NOT NULL,
    "teamMemberId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMemberPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logoData" BYTEA,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCustomField" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'TEXT',
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientCustomField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessSettings" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "brandColor" TEXT,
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
    "taxFormPreference" TEXT,
    "paymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 14 days of the quotation issue date.',
    "validityDays" INTEGER NOT NULL DEFAULT 30,
    "defaultLabourMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "defaultMaterialMarkupBp" INTEGER NOT NULL DEFAULT 0,
    "defaultOverheadPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultProfitPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultContingencyPctBp" INTEGER NOT NULL DEFAULT 0,
    "defaultDiscountType" "DiscountType" NOT NULL DEFAULT 'PERCENT',
    "defaultDiscountValueBp" INTEGER NOT NULL DEFAULT 0,
    "defaultLabourRatePence" BIGINT,
    "defaultTermsAndConditions" TEXT NOT NULL DEFAULT 'Standard terms and conditions apply.',
    "includeCancellationNotice" BOOLEAN NOT NULL DEFAULT true,
    "defaultVariationClause" TEXT NOT NULL DEFAULT 'Any variations to the agreed scope of ┬ú200 or more will be quoted separately and require written approval before work commences. Variations under ┬ú200 will be agreed verbally on-site and added to the final invoice as a separate line.',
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

To accept this quotation, sign online: {SIGN_URL}

Alternatively, reply to this email with "I accept quotation {QUOTE_NUMBER}".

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
    "dateOfBirth" TIMESTAMP(3),
    "businessDescription" TEXT,
    "businessStartDate" TIMESTAMP(3),
    "businessCessationDate" TIMESTAMP(3),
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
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
    "portalEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientTeam" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientPortalToken" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientPortalToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientSession" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StripeCustomer" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeCustomer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "clientId" TEXT,
    "quoteNumber" TEXT NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "sourceQuotationId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "tradeType" TEXT,
    "siteAddressLine1" TEXT,
    "siteAddressLine2" TEXT,
    "siteCity" TEXT,
    "sitePostcode" TEXT,
    "siteContact" TEXT,
    "startDate" TIMESTAMP(3),
    "completionDate" TIMESTAMP(3),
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
    "discountType" "DiscountType" NOT NULL DEFAULT 'PERCENT',
    "discountValueBp" INTEGER NOT NULL DEFAULT 0,
    "paymentTerms" TEXT NOT NULL DEFAULT 'Payment due within 14 days of the quotation issue date.',
    "validityDays" INTEGER NOT NULL DEFAULT 30,
    "validUntil" TIMESTAMP(3),
    "summary" TEXT,
    "scopeOfWork" TEXT,
    "scheduleJson" TEXT,
    "methodStatement" TEXT,
    "riskAssessmentJson" TEXT,
    "assumptionsJson" TEXT,
    "exclusionsJson" TEXT,
    "aiWarningsJson" TEXT,
    "aiReviewedAt" TIMESTAMP(3),
    "aiReviewedBy" TEXT,
    "customerAcceptedAt" TIMESTAMP(3),
    "customerDeclinedAt" TIMESTAMP(3),
    "customerDeclineReason" TEXT,
    "acceptanceToken" TEXT,
    "earlyStartConsent" BOOLEAN NOT NULL DEFAULT false,
    "earlyStartConsentIp" TEXT,
    "earlyStartConsentAt" TIMESTAMP(3),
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
    "issuedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "retainedUntil" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "updatedByUserId" TEXT,
    "assignedToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationLineItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "category" "LineItemCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT,
    "labourHours" DOUBLE PRECISION,
    "labourRatePencePerHour" BIGINT,
    "markupBp" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isManual" BOOLEAN NOT NULL DEFAULT true,
    "isAiSuggested" BOOLEAN NOT NULL DEFAULT false,
    "isConfirmed" BOOLEAN NOT NULL DEFAULT true,
    "attributesJson" TEXT,
    "subtotalPence" BIGINT,
    "totalPence" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuotationLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationRevision" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "dataJson" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "sourceQuotationId" TEXT,
    "type" "InvoiceType" NOT NULL DEFAULT 'INVOICE',
    "creditNoteOfId" TEXT,
    "creditNoteReason" TEXT,
    "generatedFromRecurringId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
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
    "issuedAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "retainedUntil" TIMESTAMP(3),
    "netSubtotalPence" BIGINT,
    "vatAmountPence" BIGINT,
    "grandTotalPence" BIGINT,
    "isComputed" BOOLEAN NOT NULL DEFAULT false,
    "aiWarningsJson" TEXT,
    "aiReviewedAt" TIMESTAMP(3),
    "aiReviewedBy" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "updatedByUserId" TEXT,
    "assignedToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLineItem" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "jobCostEntryId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT,
    "labourHours" DOUBLE PRECISION,
    "labourRatePencePerHour" BIGINT,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isManual" BOOLEAN NOT NULL DEFAULT true,
    "isAiSuggested" BOOLEAN NOT NULL DEFAULT false,
    "isConfirmed" BOOLEAN NOT NULL DEFAULT true,
    "subtotalPence" BIGINT,
    "totalPence" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoicePayment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "amountPence" BIGINT NOT NULL,
    "paymentRef" TEXT,
    "method" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT,
    "chequeNumber" TEXT,
    "chequeDate" TIMESTAMP(3),
    "clearedAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "bounceReason" TEXT,
    "stripeSessionId" TEXT,
    "stripePaymentIntentId" TEXT,

    CONSTRAINT "InvoicePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceRevision" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "dataJson" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiGeneration" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "userId" TEXT NOT NULL,
    "type" "AiGenerationType" NOT NULL,
    "model" TEXT,
    "prompt" TEXT NOT NULL,
    "rawResponse" TEXT,
    "validated" TEXT,
    "status" "AiGenerationStatus" NOT NULL,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT,
    "provider" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "retainedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsRecord" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "to" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" "SmsStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "retainedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "documentType" "ShareDocumentType" NOT NULL,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "certificateId" TEXT,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastAccessedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "acceptedByName" TEXT,
    "acceptedByIp" TEXT,
    "acceptedByUA" TEXT,
    "signedPdfPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "quotationId" TEXT,
    "certificateType" "CertificateType" NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "customLabel" TEXT,
    "status" "CertificateStatus" NOT NULL DEFAULT 'DRAFT',
    "source" "CertificateSource" NOT NULL DEFAULT 'GENERATED',
    "inspectionDate" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3),
    "propertyAddressLine1" TEXT,
    "propertyAddressLine2" TEXT,
    "propertyCity" TEXT,
    "propertyPostcode" TEXT,
    "dataJson" TEXT NOT NULL DEFAULT '{}',
    "engineerName" TEXT,
    "engineerSignature" TEXT,
    "engineerSignedAt" TIMESTAMP(3),
    "engineerRegNumber" TEXT,
    "engineerIdCardNumber" TEXT,
    "pdfPath" TEXT,
    "originalFileName" TEXT,
    "mimeType" TEXT,
    "fileSizeBytes" INTEGER,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "notes" TEXT,
    "status" "CalendarEventStatus" NOT NULL DEFAULT 'SCHEDULED',
    "estimatedDuration" INTEGER,
    "startTime" TIMESTAMP(3),
    "location" TEXT,
    "assignedToId" TEXT,
    "createdById" TEXT,
    "quotationId" TEXT,
    "googleEventId" TEXT,
    "syncedAt" TIMESTAMP(3),
    "enRouteStartedAt" TIMESTAMP(3),
    "onSiteStartedAt" TIMESTAMP(3),
    "arrivalLatitude" DOUBLE PRECISION,
    "arrivalLongitude" DOUBLE PRECISION,
    "departureLatitude" DOUBLE PRECISION,
    "departureLongitude" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarEventStatusLog" (
    "id" TEXT NOT NULL,
    "calendarEventId" TEXT NOT NULL,
    "status" "CalendarEventStatus" NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarEventStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeTrackingSettings" (
    "id" TEXT NOT NULL,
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
    "gdprConsentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeTrackingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "userId" TEXT NOT NULL,
    "calendarEventId" TEXT,
    "jobId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'LABOUR',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "isManualEntry" BOOLEAN NOT NULL DEFAULT false,
    "startLatitude" DOUBLE PRECISION,
    "startLongitude" DOUBLE PRECISION,
    "startAccuracy" DOUBLE PRECISION,
    "endLatitude" DOUBLE PRECISION,
    "endLongitude" DOUBLE PRECISION,
    "endAccuracy" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'TIMER',
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GpsLog" (
    "id" TEXT NOT NULL,
    "timeEntryId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GpsLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Template" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "kind" "TemplateKind" NOT NULL,
    "content" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT,
    "kind" "AttachmentKind" NOT NULL,
    "filename" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA,
    "storagePath" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sha256" TEXT,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FloorPlan" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "calibrationScalePxPerM" DOUBLE PRECISION,
    "calibrationNote" TEXT,
    "status" "FloorPlanStatus" NOT NULL DEFAULT 'UPLOADING',
    "roomsJson" TEXT,
    "rawAiResponse" TEXT,
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "FloorPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringInvoice" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "clientId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "isCisReverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "cisDeductionRate" INTEGER NOT NULL DEFAULT 2000,
    "frequency" "RecurringFrequency" NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "dayOfMonth" INTEGER,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAfterCount" INTEGER,
    "endAt" TIMESTAMP(3),
    "generatedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "RecurringInvoiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelledAt" TIMESTAMP(3),
    "cancelledReason" TEXT,
    "pausedAt" TIMESTAMP(3),
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "remindDaysBefore" INTEGER NOT NULL DEFAULT 3,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecurringInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringInvoiceLineItem" (
    "id" TEXT NOT NULL,
    "recurringInvoiceId" TEXT NOT NULL,
    "category" "LineItemCategory" NOT NULL DEFAULT 'OTHER',
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT,
    "labourHours" DOUBLE PRECISION,
    "labourRatePencePerHour" BIGINT,
    "markupBp" INTEGER,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "attributesJson" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecurringInvoiceLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "businessId" TEXT,
    "organizationId" TEXT,
    "userId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "recurringInvoiceId" TEXT,
    "action" TEXT NOT NULL,
    "metadataJson" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "businessId" TEXT,
    "actorId" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HmrcExpenseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "isDisallowable" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HmrcExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxQuarter" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" "TaxQuarterStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaxQuarter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxAdjustment" (
    "id" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaxAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentIncome" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "employerName" TEXT NOT NULL,
    "payeReference" TEXT,
    "taxCode" TEXT,
    "dateStarted" TIMESTAMP(3),
    "dateEnded" TIMESTAMP(3),
    "grossPayPence" BIGINT NOT NULL DEFAULT 0,
    "taxDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "nicDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "benefitsInKindPence" BIGINT NOT NULL DEFAULT 0,
    "expensesBenefitPence" BIGINT NOT NULL DEFAULT 0,
    "statutoryPaymentsPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmploymentIncome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavingsIncome" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "sourceName" TEXT NOT NULL,
    "accountType" "SavingsAccountType" NOT NULL DEFAULT 'TAXED_UK',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "taxDeductedPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavingsIncome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DividendIncome" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "companyName" TEXT NOT NULL,
    "shareClass" TEXT,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "taxCreditPence" BIGINT NOT NULL DEFAULT 0,
    "paymentDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DividendIncome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertyIncome" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "propertyAddress" TEXT NOT NULL,
    "propertyType" "PropertyType" NOT NULL DEFAULT 'OTHER_UK',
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PropertyIncome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PensionContribution" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "schemeType" "PensionSchemeType" NOT NULL DEFAULT 'RELIEF_AT_SOURCE',
    "grossAmountPence" BIGINT NOT NULL DEFAULT 0,
    "isOneOff" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PensionContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GiftAidDonation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "charityName" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL DEFAULT 0,
    "donationDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GiftAidDonation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapitalGain" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "assetDescription" TEXT NOT NULL,
    "category" "CapitalGainCategory" NOT NULL DEFAULT 'OTHER',
    "acquisitionDate" TIMESTAMP(3),
    "acquisitionCostPence" BIGINT NOT NULL DEFAULT 0,
    "disposalDate" TIMESTAMP(3),
    "disposalProceedsPence" BIGINT NOT NULL DEFAULT 0,
    "allowableCostsPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapitalGain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapitalAllowanceClaim" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxYear" INTEGER NOT NULL,
    "assetName" TEXT NOT NULL,
    "allowanceType" "CapitalAllowanceType" NOT NULL DEFAULT 'AIA',
    "originalCostPence" BIGINT NOT NULL DEFAULT 0,
    "poolValuePence" BIGINT NOT NULL DEFAULT 0,
    "claimAmountPence" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapitalAllowanceClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessExpense" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "taxQuarterId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "receiptPath" TEXT,
    "vatRateBp" INTEGER,
    "vatAmountPence" BIGINT,
    "isVatReclaimable" BOOLEAN NOT NULL DEFAULT false,
    "supplierVatNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineItemCategoryMapping" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "lineItemCategoryId" TEXT NOT NULL,
    "hmrcCategoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LineItemCategoryMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderSchedule" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "invoiceId" TEXT NOT NULL,
    "status" "ReminderStatus" NOT NULL DEFAULT 'ACTIVE',
    "intervalDays" INTEGER NOT NULL,
    "maxReminders" INTEGER NOT NULL DEFAULT 3,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "nextSendAt" TIMESTAMP(3) NOT NULL,
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MileageLog" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "toAddress" TEXT NOT NULL,
    "fromPostcode" TEXT,
    "toPostcode" TEXT,
    "distanceSource" TEXT,
    "purpose" TEXT NOT NULL,
    "distanceMiles" DOUBLE PRECISION NOT NULL,
    "ratePerMilePence" INTEGER NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "vehicleType" TEXT NOT NULL DEFAULT 'car',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MileageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobCosting" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "quotationId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "title" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PLANNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobCosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobCostEntry" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT,
    "notes" TEXT,
    "assetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobCostEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "purchaseDate" TIMESTAMP(3),
    "purchaseCostPence" BIGINT NOT NULL,
    "depreciationMethod" "DepreciationMethod" NOT NULL DEFAULT 'STRAIGHT_LINE',
    "usefulLifeMonths" INTEGER NOT NULL DEFAULT 60,
    "status" "AssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobAsset" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMP(3),

    CONSTRAINT "JobAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CisDeduction" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "amountPence" BIGINT NOT NULL,
    "rate" INTEGER NOT NULL,
    "deductionDate" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CisDeduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VatComputation" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "totalSalesPence" BIGINT NOT NULL DEFAULT 0,
    "totalPurchasesPence" BIGINT NOT NULL DEFAULT 0,
    "vatDuePence" BIGINT NOT NULL DEFAULT 0,
    "vatReclaimedPence" BIGINT NOT NULL DEFAULT 0,
    "netVatDuePence" BIGINT NOT NULL DEFAULT 0,
    "salesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "purchasesBreakdownJson" TEXT NOT NULL DEFAULT '[]',
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VatComputation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VatTransaction" (
    "id" TEXT NOT NULL,
    "computationId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "supplierBillId" TEXT,
    "type" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "vatAmountPence" BIGINT NOT NULL,
    "vatRateBp" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VatTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankImport" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "transactionCount" INTEGER NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" TEXT NOT NULL,
    "bankImportId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amountPence" BIGINT NOT NULL,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "matchedExpenseId" TEXT,
    "matchedInvoiceId" TEXT,
    "matchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "county" TEXT,
    "postcode" TEXT,
    "website" TEXT,
    "vatNumber" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "poNumber" TEXT NOT NULL,
    "status" "PoStatus" NOT NULL DEFAULT 'DRAFT',
    "supplierId" TEXT,
    "jobId" TEXT,
    "quotationId" TEXT,
    "invoiceId" TEXT,
    "deliveryAddress" TEXT,
    "requiredDate" TIMESTAMP(3),
    "expectedDate" TIMESTAMP(3),
    "subtotalPence" BIGINT NOT NULL DEFAULT 0,
    "vatBp" INTEGER NOT NULL DEFAULT 2000,
    "totalPence" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "billedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLineItem" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT NOT NULL,
    "totalPence" BIGINT NOT NULL,
    "taxRateBp" INTEGER NOT NULL DEFAULT 2000,
    "category" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrderLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderActivity" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "userId" TEXT,
    "userName" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrderActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierBill" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "supplierId" TEXT,
    "billNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "supplierVatNumber" TEXT,
    "isVatRegistered" BOOLEAN NOT NULL DEFAULT true,
    "dateIssued" TIMESTAMP(3) NOT NULL,
    "dateReceived" TIMESTAMP(3),
    "datePaid" TIMESTAMP(3),
    "subtotalPence" BIGINT NOT NULL DEFAULT 0,
    "vatAmountPence" BIGINT NOT NULL DEFAULT 0,
    "totalPence" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "poId" TEXT,
    "jobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierBillLineItem" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT '',
    "unitCostPence" BIGINT NOT NULL,
    "vatRateBp" INTEGER NOT NULL DEFAULT 2000,
    "totalPence" BIGINT NOT NULL,
    "category" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierBillLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "scopes" TEXT NOT NULL DEFAULT '[]',
    "expiresAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookSubscription" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "events" TEXT NOT NULL DEFAULT '[]',
    "secret" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastTriggeredAt" TIMESTAMP(3),

    CONSTRAINT "WebhookSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" TEXT NOT NULL,
    "webhookId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "responseStatus" INTEGER,
    "responseBody" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OAuthConnection" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "scope" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "csvText" TEXT NOT NULL,
    "mappingJson" TEXT,
    "depth" TEXT,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedExistingCount" INTEGER NOT NULL DEFAULT 0,
    "skippedInFileCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "errorsJson" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationConfig" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecret" TEXT NOT NULL,
    "redirectUri" TEXT,
    "environment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsConfig" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'twilio',
    "accountSid" TEXT NOT NULL,
    "authToken" TEXT NOT NULL,
    "fromNumber" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "twoFactor_userId_key" ON "twoFactor"("userId");

-- CreateIndex
CREATE INDEX "Member_organizationId_idx" ON "Member"("organizationId");

-- CreateIndex
CREATE INDEX "Member_userId_idx" ON "Member"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Member_organizationId_userId_key" ON "Member"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "Invitation_organizationId_idx" ON "Invitation"("organizationId");

-- CreateIndex
CREATE INDEX "Invitation_email_idx" ON "Invitation"("email");

-- CreateIndex
CREATE INDEX "Team_organizationId_idx" ON "Team"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_membershipKey_key" ON "TeamMember"("membershipKey");

-- CreateIndex
CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");

-- CreateIndex
CREATE INDEX "TeamMember_userId_idx" ON "TeamMember"("userId");

-- CreateIndex
CREATE INDEX "TeamMemberPermission_teamMemberId_idx" ON "TeamMemberPermission"("teamMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMemberPermission_teamMemberId_permission_key" ON "TeamMemberPermission"("teamMemberId", "permission");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Business_slug_key" ON "Business"("slug");

-- CreateIndex
CREATE INDEX "Business_ownerId_idx" ON "Business"("ownerId");

-- CreateIndex
CREATE INDEX "Business_organizationId_idx" ON "Business"("organizationId");

-- CreateIndex
CREATE INDEX "ClientCustomField_businessId_idx" ON "ClientCustomField"("businessId");

-- CreateIndex
CREATE INDEX "ClientCustomField_organizationId_idx" ON "ClientCustomField"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientCustomField_businessId_name_key" ON "ClientCustomField"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSettings_businessId_key" ON "BusinessSettings"("businessId");

-- CreateIndex
CREATE INDEX "BusinessSettings_organizationId_idx" ON "BusinessSettings"("organizationId");

-- CreateIndex
CREATE INDEX "Client_businessId_name_idx" ON "Client"("businessId", "name");

-- CreateIndex
CREATE INDEX "Client_businessId_deletedAt_idx" ON "Client"("businessId", "deletedAt");

-- CreateIndex
CREATE INDEX "Client_organizationId_idx" ON "Client"("organizationId");

-- CreateIndex
CREATE INDEX "ClientTeam_teamId_idx" ON "ClientTeam"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientTeam_clientId_teamId_key" ON "ClientTeam"("clientId", "teamId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientPortalToken_token_key" ON "ClientPortalToken"("token");

-- CreateIndex
CREATE INDEX "ClientPortalToken_token_idx" ON "ClientPortalToken"("token");

-- CreateIndex
CREATE INDEX "ClientPortalToken_clientId_createdAt_idx" ON "ClientPortalToken"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClientSession_token_key" ON "ClientSession"("token");

-- CreateIndex
CREATE INDEX "ClientSession_token_idx" ON "ClientSession"("token");

-- CreateIndex
CREATE INDEX "ClientSession_clientId_expiresAt_idx" ON "ClientSession"("clientId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "StripeCustomer_stripeCustomerId_key" ON "StripeCustomer"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "StripeCustomer_clientId_idx" ON "StripeCustomer"("clientId");

-- CreateIndex
CREATE INDEX "StripeCustomer_businessId_idx" ON "StripeCustomer"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_acceptanceToken_key" ON "Quotation"("acceptanceToken");

-- CreateIndex
CREATE INDEX "Quotation_businessId_status_idx" ON "Quotation"("businessId", "status");

-- CreateIndex
CREATE INDEX "Quotation_businessId_createdAt_idx" ON "Quotation"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Quotation_clientId_idx" ON "Quotation"("clientId");

-- CreateIndex
CREATE INDEX "Quotation_createdById_idx" ON "Quotation"("createdById");

-- CreateIndex
CREATE INDEX "Quotation_organizationId_idx" ON "Quotation"("organizationId");

-- CreateIndex
CREATE INDEX "Quotation_assignedToId_idx" ON "Quotation"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_businessId_quoteNumber_key" ON "Quotation"("businessId", "quoteNumber");

-- CreateIndex
CREATE INDEX "QuotationLineItem_quotationId_sortOrder_idx" ON "QuotationLineItem"("quotationId", "sortOrder");

-- CreateIndex
CREATE INDEX "QuotationRevision_quotationId_createdAt_idx" ON "QuotationRevision"("quotationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationRevision_quotationId_revisionNumber_key" ON "QuotationRevision"("quotationId", "revisionNumber");

-- CreateIndex
CREATE INDEX "Invoice_businessId_status_idx" ON "Invoice"("businessId", "status");

-- CreateIndex
CREATE INDEX "Invoice_businessId_createdAt_idx" ON "Invoice"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_businessId_type_idx" ON "Invoice"("businessId", "type");

-- CreateIndex
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");

-- CreateIndex
CREATE INDEX "Invoice_creditNoteOfId_idx" ON "Invoice"("creditNoteOfId");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_idx" ON "Invoice"("organizationId");

-- CreateIndex
CREATE INDEX "Invoice_assignedToId_idx" ON "Invoice"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_businessId_invoiceNumber_key" ON "Invoice"("businessId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLineItem_jobCostEntryId_key" ON "InvoiceLineItem"("jobCostEntryId");

-- CreateIndex
CREATE INDEX "InvoiceLineItem_invoiceId_sortOrder_idx" ON "InvoiceLineItem"("invoiceId", "sortOrder");

-- CreateIndex
CREATE INDEX "InvoicePayment_businessId_idx" ON "InvoicePayment"("businessId");

-- CreateIndex
CREATE INDEX "InvoicePayment_invoiceId_receivedAt_idx" ON "InvoicePayment"("invoiceId", "receivedAt");

-- CreateIndex
CREATE INDEX "InvoicePayment_recordedById_idx" ON "InvoicePayment"("recordedById");

-- CreateIndex
CREATE INDEX "InvoicePayment_paymentRef_idx" ON "InvoicePayment"("paymentRef");

-- CreateIndex
CREATE INDEX "InvoicePayment_organizationId_idx" ON "InvoicePayment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoicePayment_stripePaymentIntentId_key" ON "InvoicePayment"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "InvoiceRevision_invoiceId_createdAt_idx" ON "InvoiceRevision"("invoiceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceRevision_invoiceId_revisionNumber_key" ON "InvoiceRevision"("invoiceId", "revisionNumber");

-- CreateIndex
CREATE INDEX "AiGeneration_businessId_createdAt_idx" ON "AiGeneration"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "AiGeneration_quotationId_idx" ON "AiGeneration"("quotationId");

-- CreateIndex
CREATE INDEX "AiGeneration_invoiceId_idx" ON "AiGeneration"("invoiceId");

-- CreateIndex
CREATE INDEX "AiGeneration_organizationId_idx" ON "AiGeneration"("organizationId");

-- CreateIndex
CREATE INDEX "EmailRecord_businessId_createdAt_idx" ON "EmailRecord"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "EmailRecord_quotationId_idx" ON "EmailRecord"("quotationId");

-- CreateIndex
CREATE INDEX "EmailRecord_invoiceId_idx" ON "EmailRecord"("invoiceId");

-- CreateIndex
CREATE INDEX "EmailRecord_providerMessageId_idx" ON "EmailRecord"("providerMessageId");

-- CreateIndex
CREATE INDEX "EmailRecord_organizationId_idx" ON "EmailRecord"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailRecord_providerMessageId_provider_key" ON "EmailRecord"("providerMessageId", "provider");

-- CreateIndex
CREATE INDEX "SmsRecord_businessId_createdAt_idx" ON "SmsRecord"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "SmsRecord_quotationId_idx" ON "SmsRecord"("quotationId");

-- CreateIndex
CREATE INDEX "SmsRecord_invoiceId_idx" ON "SmsRecord"("invoiceId");

-- CreateIndex
CREATE INDEX "SmsRecord_providerMessageId_idx" ON "SmsRecord"("providerMessageId");

-- CreateIndex
CREATE INDEX "SmsRecord_organizationId_idx" ON "SmsRecord"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_token_key" ON "ShareLink"("token");

-- CreateIndex
CREATE INDEX "ShareLink_businessId_createdAt_idx" ON "ShareLink"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "ShareLink_quotationId_idx" ON "ShareLink"("quotationId");

-- CreateIndex
CREATE INDEX "ShareLink_invoiceId_idx" ON "ShareLink"("invoiceId");

-- CreateIndex
CREATE INDEX "ShareLink_organizationId_idx" ON "ShareLink"("organizationId");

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

-- CreateIndex
CREATE INDEX "CalendarEvent_businessId_date_idx" ON "CalendarEvent"("businessId", "date");

-- CreateIndex
CREATE INDEX "CalendarEvent_organizationId_idx" ON "CalendarEvent"("organizationId");

-- CreateIndex
CREATE INDEX "CalendarEvent_assignedToId_idx" ON "CalendarEvent"("assignedToId");

-- CreateIndex
CREATE INDEX "CalendarEvent_quotationId_idx" ON "CalendarEvent"("quotationId");

-- CreateIndex
CREATE INDEX "CalendarEventStatusLog_calendarEventId_idx" ON "CalendarEventStatusLog"("calendarEventId");

-- CreateIndex
CREATE UNIQUE INDEX "TimeTrackingSettings_businessId_key" ON "TimeTrackingSettings"("businessId");

-- CreateIndex
CREATE INDEX "TimeEntry_businessId_userId_startedAt_idx" ON "TimeEntry"("businessId", "userId", "startedAt");

-- CreateIndex
CREATE INDEX "TimeEntry_businessId_calendarEventId_idx" ON "TimeEntry"("businessId", "calendarEventId");

-- CreateIndex
CREATE INDEX "GpsLog_timeEntryId_recordedAt_idx" ON "GpsLog"("timeEntryId", "recordedAt");

-- CreateIndex
CREATE INDEX "Template_businessId_kind_idx" ON "Template"("businessId", "kind");

-- CreateIndex
CREATE INDEX "Template_organizationId_idx" ON "Template"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Template_businessId_kind_name_key" ON "Template"("businessId", "kind", "name");

-- CreateIndex
CREATE INDEX "Attachment_businessId_kind_idx" ON "Attachment"("businessId", "kind");

-- CreateIndex
CREATE INDEX "Attachment_quotationId_idx" ON "Attachment"("quotationId");

-- CreateIndex
CREATE INDEX "Attachment_organizationId_idx" ON "Attachment"("organizationId");

-- CreateIndex
CREATE INDEX "FloorPlan_businessId_idx" ON "FloorPlan"("businessId");

-- CreateIndex
CREATE INDEX "FloorPlan_quotationId_idx" ON "FloorPlan"("quotationId");

-- CreateIndex
CREATE INDEX "FloorPlan_organizationId_idx" ON "FloorPlan"("organizationId");

-- CreateIndex
CREATE INDEX "RecurringInvoice_businessId_status_nextRunAt_idx" ON "RecurringInvoice"("businessId", "status", "nextRunAt");

-- CreateIndex
CREATE INDEX "RecurringInvoice_businessId_nextRunAt_idx" ON "RecurringInvoice"("businessId", "nextRunAt");

-- CreateIndex
CREATE INDEX "RecurringInvoice_organizationId_idx" ON "RecurringInvoice"("organizationId");

-- CreateIndex
CREATE INDEX "AuditEvent_businessId_createdAt_idx" ON "AuditEvent"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_quotationId_idx" ON "AuditEvent"("quotationId");

-- CreateIndex
CREATE INDEX "AuditEvent_invoiceId_idx" ON "AuditEvent"("invoiceId");

-- CreateIndex
CREATE INDEX "AuditEvent_organizationId_idx" ON "AuditEvent"("organizationId");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_organizationId_idx" ON "Notification"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "HmrcExpenseCategory_name_key" ON "HmrcExpenseCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "HmrcExpenseCategory_code_key" ON "HmrcExpenseCategory"("code");

-- CreateIndex
CREATE INDEX "TaxQuarter_businessId_taxYear_idx" ON "TaxQuarter"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "TaxQuarter_organizationId_idx" ON "TaxQuarter"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxQuarter_businessId_taxYear_quarter_key" ON "TaxQuarter"("businessId", "taxYear", "quarter");

-- CreateIndex
CREATE INDEX "TaxAdjustment_businessId_taxYear_idx" ON "TaxAdjustment"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "TaxAdjustment_organizationId_idx" ON "TaxAdjustment"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxAdjustment_businessId_taxYear_key" ON "TaxAdjustment"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "EmploymentIncome_businessId_taxYear_idx" ON "EmploymentIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "EmploymentIncome_organizationId_idx" ON "EmploymentIncome"("organizationId");

-- CreateIndex
CREATE INDEX "SavingsIncome_businessId_taxYear_idx" ON "SavingsIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "SavingsIncome_organizationId_idx" ON "SavingsIncome"("organizationId");

-- CreateIndex
CREATE INDEX "DividendIncome_businessId_taxYear_idx" ON "DividendIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "DividendIncome_organizationId_idx" ON "DividendIncome"("organizationId");

-- CreateIndex
CREATE INDEX "PropertyIncome_businessId_taxYear_idx" ON "PropertyIncome"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "PropertyIncome_organizationId_idx" ON "PropertyIncome"("organizationId");

-- CreateIndex
CREATE INDEX "PensionContribution_businessId_taxYear_idx" ON "PensionContribution"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "PensionContribution_organizationId_idx" ON "PensionContribution"("organizationId");

-- CreateIndex
CREATE INDEX "GiftAidDonation_businessId_taxYear_idx" ON "GiftAidDonation"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "GiftAidDonation_organizationId_idx" ON "GiftAidDonation"("organizationId");

-- CreateIndex
CREATE INDEX "CapitalGain_businessId_taxYear_idx" ON "CapitalGain"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "CapitalGain_organizationId_idx" ON "CapitalGain"("organizationId");

-- CreateIndex
CREATE INDEX "CapitalAllowanceClaim_businessId_taxYear_idx" ON "CapitalAllowanceClaim"("businessId", "taxYear");

-- CreateIndex
CREATE INDEX "CapitalAllowanceClaim_organizationId_idx" ON "CapitalAllowanceClaim"("organizationId");

-- CreateIndex
CREATE INDEX "BusinessExpense_businessId_taxQuarterId_idx" ON "BusinessExpense"("businessId", "taxQuarterId");

-- CreateIndex
CREATE INDEX "BusinessExpense_businessId_date_idx" ON "BusinessExpense"("businessId", "date");

-- CreateIndex
CREATE INDEX "BusinessExpense_organizationId_idx" ON "BusinessExpense"("organizationId");

-- CreateIndex
CREATE INDEX "LineItemCategoryMapping_businessId_idx" ON "LineItemCategoryMapping"("businessId");

-- CreateIndex
CREATE INDEX "LineItemCategoryMapping_organizationId_idx" ON "LineItemCategoryMapping"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "LineItemCategoryMapping_businessId_lineItemCategoryId_key" ON "LineItemCategoryMapping"("businessId", "lineItemCategoryId");

-- CreateIndex
CREATE INDEX "ReminderSchedule_businessId_status_nextSendAt_idx" ON "ReminderSchedule"("businessId", "status", "nextSendAt");

-- CreateIndex
CREATE INDEX "ReminderSchedule_invoiceId_idx" ON "ReminderSchedule"("invoiceId");

-- CreateIndex
CREATE INDEX "ReminderSchedule_organizationId_idx" ON "ReminderSchedule"("organizationId");

-- CreateIndex
CREATE INDEX "MileageLog_businessId_date_idx" ON "MileageLog"("businessId", "date");

-- CreateIndex
CREATE INDEX "MileageLog_businessId_createdAt_idx" ON "MileageLog"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "MileageLog_organizationId_idx" ON "MileageLog"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "JobCosting_quotationId_key" ON "JobCosting"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "JobCosting_invoiceId_key" ON "JobCosting"("invoiceId");

-- CreateIndex
CREATE INDEX "JobCosting_businessId_status_idx" ON "JobCosting"("businessId", "status");

-- CreateIndex
CREATE INDEX "JobCosting_businessId_createdAt_idx" ON "JobCosting"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "JobCosting_organizationId_idx" ON "JobCosting"("organizationId");

-- CreateIndex
CREATE INDEX "JobCostEntry_jobId_date_idx" ON "JobCostEntry"("jobId", "date");

-- CreateIndex
CREATE INDEX "Asset_businessId_status_idx" ON "Asset"("businessId", "status");

-- CreateIndex
CREATE INDEX "Asset_organizationId_idx" ON "Asset"("organizationId");

-- CreateIndex
CREATE INDEX "JobAsset_jobId_idx" ON "JobAsset"("jobId");

-- CreateIndex
CREATE INDEX "JobAsset_assetId_idx" ON "JobAsset"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "JobAsset_jobId_assetId_key" ON "JobAsset"("jobId", "assetId");

-- CreateIndex
CREATE INDEX "CisDeduction_businessId_idx" ON "CisDeduction"("businessId");

-- CreateIndex
CREATE INDEX "CisDeduction_invoiceId_idx" ON "CisDeduction"("invoiceId");

-- CreateIndex
CREATE INDEX "CisDeduction_businessId_recordedAt_idx" ON "CisDeduction"("businessId", "recordedAt");

-- CreateIndex
CREATE INDEX "CisDeduction_organizationId_idx" ON "CisDeduction"("organizationId");

-- CreateIndex
CREATE INDEX "VatComputation_businessId_idx" ON "VatComputation"("businessId");

-- CreateIndex
CREATE INDEX "VatComputation_businessId_periodStart_periodEnd_idx" ON "VatComputation"("businessId", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "VatComputation_organizationId_idx" ON "VatComputation"("organizationId");

-- CreateIndex
CREATE INDEX "VatTransaction_computationId_idx" ON "VatTransaction"("computationId");

-- CreateIndex
CREATE INDEX "VatTransaction_invoiceId_idx" ON "VatTransaction"("invoiceId");

-- CreateIndex
CREATE INDEX "VatTransaction_supplierBillId_idx" ON "VatTransaction"("supplierBillId");

-- CreateIndex
CREATE INDEX "Receipt_businessId_idx" ON "Receipt"("businessId");

-- CreateIndex
CREATE INDEX "Receipt_businessId_ocrStatus_idx" ON "Receipt"("businessId", "ocrStatus");

-- CreateIndex
CREATE INDEX "Receipt_expenseId_idx" ON "Receipt"("expenseId");

-- CreateIndex
CREATE INDEX "Receipt_businessId_createdAt_idx" ON "Receipt"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Receipt_organizationId_idx" ON "Receipt"("organizationId");

-- CreateIndex
CREATE INDEX "BankImport_businessId_createdAt_idx" ON "BankImport"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "BankImport_organizationId_idx" ON "BankImport"("organizationId");

-- CreateIndex
CREATE INDEX "BankTransaction_businessId_status_idx" ON "BankTransaction"("businessId", "status");

-- CreateIndex
CREATE INDEX "BankTransaction_businessId_date_idx" ON "BankTransaction"("businessId", "date");

-- CreateIndex
CREATE INDEX "BankTransaction_bankImportId_idx" ON "BankTransaction"("bankImportId");

-- CreateIndex
CREATE INDEX "BankTransaction_matchedExpenseId_idx" ON "BankTransaction"("matchedExpenseId");

-- CreateIndex
CREATE INDEX "BankTransaction_matchedInvoiceId_idx" ON "BankTransaction"("matchedInvoiceId");

-- CreateIndex
CREATE INDEX "BankTransaction_organizationId_idx" ON "BankTransaction"("organizationId");

-- CreateIndex
CREATE INDEX "Supplier_businessId_name_idx" ON "Supplier"("businessId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_poNumber_key" ON "PurchaseOrder"("poNumber");

-- CreateIndex
CREATE INDEX "PurchaseOrder_businessId_status_idx" ON "PurchaseOrder"("businessId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_businessId_supplierId_idx" ON "PurchaseOrder"("businessId", "supplierId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_businessId_jobId_idx" ON "PurchaseOrder"("businessId", "jobId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_invoiceId_idx" ON "PurchaseOrder"("invoiceId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_organizationId_idx" ON "PurchaseOrder"("organizationId");

-- CreateIndex
CREATE INDEX "PurchaseOrderLineItem_poId_idx" ON "PurchaseOrderLineItem"("poId");

-- CreateIndex
CREATE INDEX "PurchaseOrderActivity_poId_createdAt_idx" ON "PurchaseOrderActivity"("poId", "createdAt");

-- CreateIndex
CREATE INDEX "SupplierBill_businessId_status_idx" ON "SupplierBill"("businessId", "status");

-- CreateIndex
CREATE INDEX "SupplierBill_businessId_dateIssued_idx" ON "SupplierBill"("businessId", "dateIssued");

-- CreateIndex
CREATE INDEX "SupplierBill_supplierId_idx" ON "SupplierBill"("supplierId");

-- CreateIndex
CREATE INDEX "SupplierBill_organizationId_idx" ON "SupplierBill"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierBill_businessId_billNumber_key" ON "SupplierBill"("businessId", "billNumber");

-- CreateIndex
CREATE INDEX "SupplierBillLineItem_billId_idx" ON "SupplierBillLineItem"("billId");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "ApiKey_businessId_idx" ON "ApiKey"("businessId");

-- CreateIndex
CREATE INDEX "ApiKey_keyHash_idx" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "WebhookSubscription_businessId_idx" ON "WebhookSubscription"("businessId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_webhookId_status_idx" ON "WebhookDelivery"("webhookId", "status");

-- CreateIndex
CREATE INDEX "WebhookDelivery_webhookId_createdAt_idx" ON "WebhookDelivery"("webhookId", "createdAt");

-- CreateIndex
CREATE INDEX "OAuthConnection_businessId_idx" ON "OAuthConnection"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "OAuthConnection_businessId_provider_key" ON "OAuthConnection"("businessId", "provider");

-- CreateIndex
CREATE INDEX "ImportJob_businessId_status_idx" ON "ImportJob"("businessId", "status");

-- CreateIndex
CREATE INDEX "ImportJob_userId_idx" ON "ImportJob"("userId");

-- CreateIndex
CREATE INDEX "IntegrationConfig_businessId_idx" ON "IntegrationConfig"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationConfig_businessId_provider_key" ON "IntegrationConfig"("businessId", "provider");

-- CreateIndex
CREATE INDEX "SmsConfig_businessId_idx" ON "SmsConfig"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "SmsConfig_businessId_key" ON "SmsConfig"("businessId");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "twoFactor" ADD CONSTRAINT "twoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMemberPermission" ADD CONSTRAINT "TeamMemberPermission_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCustomField" ADD CONSTRAINT "ClientCustomField_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCustomField" ADD CONSTRAINT "ClientCustomField_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSettings" ADD CONSTRAINT "BusinessSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSettings" ADD CONSTRAINT "BusinessSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientTeam" ADD CONSTRAINT "ClientTeam_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientTeam" ADD CONSTRAINT "ClientTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPortalToken" ADD CONSTRAINT "ClientPortalToken_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSession" ADD CONSTRAINT "ClientSession_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeCustomer" ADD CONSTRAINT "StripeCustomer_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeCustomer" ADD CONSTRAINT "StripeCustomer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLineItem" ADD CONSTRAINT "QuotationLineItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationRevision" ADD CONSTRAINT "QuotationRevision_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationRevision" ADD CONSTRAINT "QuotationRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_sourceQuotationId_fkey" FOREIGN KEY ("sourceQuotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_creditNoteOfId_fkey" FOREIGN KEY ("creditNoteOfId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_generatedFromRecurringId_fkey" FOREIGN KEY ("generatedFromRecurringId") REFERENCES "RecurringInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLineItem" ADD CONSTRAINT "InvoiceLineItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoicePayment" ADD CONSTRAINT "InvoicePayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceRevision" ADD CONSTRAINT "InvoiceRevision_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceRevision" ADD CONSTRAINT "InvoiceRevision_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailRecord" ADD CONSTRAINT "EmailRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailRecord" ADD CONSTRAINT "EmailRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailRecord" ADD CONSTRAINT "EmailRecord_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailRecord" ADD CONSTRAINT "EmailRecord_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsRecord" ADD CONSTRAINT "SmsRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsRecord" ADD CONSTRAINT "SmsRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsRecord" ADD CONSTRAINT "SmsRecord_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsRecord" ADD CONSTRAINT "SmsRecord_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "Certificate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventStatusLog" ADD CONSTRAINT "CalendarEventStatusLog_calendarEventId_fkey" FOREIGN KEY ("calendarEventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEventStatusLog" ADD CONSTRAINT "CalendarEventStatusLog_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeTrackingSettings" ADD CONSTRAINT "TimeTrackingSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_calendarEventId_fkey" FOREIGN KEY ("calendarEventId") REFERENCES "CalendarEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpsLog" ADD CONSTRAINT "GpsLog_timeEntryId_fkey" FOREIGN KEY ("timeEntryId") REFERENCES "TimeEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Template" ADD CONSTRAINT "Template_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Template" ADD CONSTRAINT "Template_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FloorPlan" ADD CONSTRAINT "FloorPlan_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringInvoice" ADD CONSTRAINT "RecurringInvoice_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringInvoice" ADD CONSTRAINT "RecurringInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringInvoice" ADD CONSTRAINT "RecurringInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringInvoiceLineItem" ADD CONSTRAINT "RecurringInvoiceLineItem_recurringInvoiceId_fkey" FOREIGN KEY ("recurringInvoiceId") REFERENCES "RecurringInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_recurringInvoiceId_fkey" FOREIGN KEY ("recurringInvoiceId") REFERENCES "RecurringInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxQuarter" ADD CONSTRAINT "TaxQuarter_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxQuarter" ADD CONSTRAINT "TaxQuarter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxAdjustment" ADD CONSTRAINT "TaxAdjustment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxAdjustment" ADD CONSTRAINT "TaxAdjustment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentIncome" ADD CONSTRAINT "EmploymentIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentIncome" ADD CONSTRAINT "EmploymentIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsIncome" ADD CONSTRAINT "SavingsIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsIncome" ADD CONSTRAINT "SavingsIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DividendIncome" ADD CONSTRAINT "DividendIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DividendIncome" ADD CONSTRAINT "DividendIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyIncome" ADD CONSTRAINT "PropertyIncome_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyIncome" ADD CONSTRAINT "PropertyIncome_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PensionContribution" ADD CONSTRAINT "PensionContribution_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PensionContribution" ADD CONSTRAINT "PensionContribution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftAidDonation" ADD CONSTRAINT "GiftAidDonation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GiftAidDonation" ADD CONSTRAINT "GiftAidDonation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapitalGain" ADD CONSTRAINT "CapitalGain_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapitalGain" ADD CONSTRAINT "CapitalGain_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapitalAllowanceClaim" ADD CONSTRAINT "CapitalAllowanceClaim_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapitalAllowanceClaim" ADD CONSTRAINT "CapitalAllowanceClaim_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessExpense" ADD CONSTRAINT "BusinessExpense_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessExpense" ADD CONSTRAINT "BusinessExpense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessExpense" ADD CONSTRAINT "BusinessExpense_taxQuarterId_fkey" FOREIGN KEY ("taxQuarterId") REFERENCES "TaxQuarter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessExpense" ADD CONSTRAINT "BusinessExpense_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineItemCategoryMapping" ADD CONSTRAINT "LineItemCategoryMapping_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineItemCategoryMapping" ADD CONSTRAINT "LineItemCategoryMapping_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineItemCategoryMapping" ADD CONSTRAINT "LineItemCategoryMapping_hmrcCategoryId_fkey" FOREIGN KEY ("hmrcCategoryId") REFERENCES "HmrcExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MileageLog" ADD CONSTRAINT "MileageLog_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MileageLog" ADD CONSTRAINT "MileageLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCosting" ADD CONSTRAINT "JobCosting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCosting" ADD CONSTRAINT "JobCosting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCosting" ADD CONSTRAINT "JobCosting_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCosting" ADD CONSTRAINT "JobCosting_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCostEntry" ADD CONSTRAINT "JobCostEntry_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobCostEntry" ADD CONSTRAINT "JobCostEntry_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobAsset" ADD CONSTRAINT "JobAsset_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobAsset" ADD CONSTRAINT "JobAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CisDeduction" ADD CONSTRAINT "CisDeduction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CisDeduction" ADD CONSTRAINT "CisDeduction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CisDeduction" ADD CONSTRAINT "CisDeduction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VatComputation" ADD CONSTRAINT "VatComputation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VatComputation" ADD CONSTRAINT "VatComputation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VatTransaction" ADD CONSTRAINT "VatTransaction_computationId_fkey" FOREIGN KEY ("computationId") REFERENCES "VatComputation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VatTransaction" ADD CONSTRAINT "VatTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VatTransaction" ADD CONSTRAINT "VatTransaction_supplierBillId_fkey" FOREIGN KEY ("supplierBillId") REFERENCES "SupplierBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "BusinessExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankImport" ADD CONSTRAINT "BankImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankImport" ADD CONSTRAINT "BankImport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_bankImportId_fkey" FOREIGN KEY ("bankImportId") REFERENCES "BankImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_matchedExpenseId_fkey" FOREIGN KEY ("matchedExpenseId") REFERENCES "BusinessExpense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_matchedInvoiceId_fkey" FOREIGN KEY ("matchedInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLineItem" ADD CONSTRAINT "PurchaseOrderLineItem_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderActivity" ADD CONSTRAINT "PurchaseOrderActivity_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBill" ADD CONSTRAINT "SupplierBill_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobCosting"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierBillLineItem" ADD CONSTRAINT "SupplierBillLineItem_billId_fkey" FOREIGN KEY ("billId") REFERENCES "SupplierBill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookSubscription" ADD CONSTRAINT "WebhookSubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "WebhookSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthConnection" ADD CONSTRAINT "OAuthConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationConfig" ADD CONSTRAINT "IntegrationConfig_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsConfig" ADD CONSTRAINT "SmsConfig_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

