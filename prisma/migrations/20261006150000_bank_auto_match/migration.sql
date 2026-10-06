-- AlterTable
ALTER TABLE "BankTransaction" ADD COLUMN     "matchedVia" TEXT;

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "bankAutoMatchEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "bankAutoMatchEnabledAt" TIMESTAMP(3);