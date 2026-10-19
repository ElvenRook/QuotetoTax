-- DropForeignKey
ALTER TABLE "SmsConfig" DROP CONSTRAINT "SmsConfig_businessId_fkey";

-- DropForeignKey
ALTER TABLE "SmsRecord" DROP CONSTRAINT "SmsRecord_businessId_fkey";

-- DropForeignKey
ALTER TABLE "SmsRecord" DROP CONSTRAINT "SmsRecord_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "SmsRecord" DROP CONSTRAINT "SmsRecord_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "SmsRecord" DROP CONSTRAINT "SmsRecord_quotationId_fkey";

-- AlterTable
ALTER TABLE "CalendarEvent" DROP COLUMN "smsDayBeforeSentAt",
DROP COLUMN "smsMorningOfSentAt";

-- AlterTable
ALTER TABLE "Client" DROP COLUMN "smsChaserOptOut";

-- DropTable
DROP TABLE "SmsConfig";

-- DropTable
DROP TABLE "SmsRecord";

-- DropEnum
DROP TYPE "SmsStatus";

