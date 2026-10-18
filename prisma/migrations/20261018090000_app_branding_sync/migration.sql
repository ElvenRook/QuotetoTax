-- Repair pre-existing schema↔migrations drift (discovered 2026-10-18).
-- AppBranding existed in schema.prisma (applied via db:push) but had no
-- migration, so a fresh `migrate deploy` never created the table and the
-- /api/app-branding/* endpoints 500'd on new installs. The BusinessSettings
-- defaults also drifted: the init migration stored mojibake "┬ú" text where
-- the schema declares a proper "£" default.

-- AlterTable
ALTER TABLE "BusinessSettings" ALTER COLUMN "defaultVariationClause" SET DEFAULT 'Any variations to the agreed scope of £200 or more will be quoted separately and require written approval before work commences. Variations under £200 will be agreed verbally on-site and added to the final invoice as a separate line.',
ALTER COLUMN "defaultEmailMessage" SET DEFAULT 'Dear {CLIENT_NAME},

Please find attached our quotation {QUOTE_NUMBER} for your consideration.

To accept this quotation, sign online: {SIGN_URL}

Alternatively, reply to this email with "I accept quotation {QUOTE_NUMBER}".

Please note you have the right to cancel this contract within 14 days of acceptance. For full details, see the cancellation notice in the attached quotation.

If you have any questions, please do not hesitate to contact us.

Kind regards,
{BUSINESS_NAME}

Site photos are attached separately where available.';

-- CreateTable
-- IF NOT EXISTS: drifted installs (where the table arrived via db:push) skip
-- cleanly; fresh `migrate deploy` installs create it. Idempotent by design.
CREATE TABLE IF NOT EXISTS "AppBranding" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "logoData" BYTEA,
    "logoMimeType" TEXT,
    "logoSizeBytes" INTEGER,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppBranding_pkey" PRIMARY KEY ("id")
);
