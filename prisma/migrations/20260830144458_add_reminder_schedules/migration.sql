-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN "reminderConfigJson" TEXT;

-- CreateTable
CREATE TABLE "ReminderSchedule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessId" TEXT NOT NULL,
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
    CONSTRAINT "ReminderSchedule_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ReminderSchedule_businessId_status_nextSendAt_idx" ON "ReminderSchedule"("businessId", "status", "nextSendAt");

-- CreateIndex
CREATE INDEX "ReminderSchedule_invoiceId_idx" ON "ReminderSchedule"("invoiceId");
