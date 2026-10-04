-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "smsDayBeforeSentAt" TIMESTAMP(3),
ADD COLUMN     "smsMorningOfSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "smsChaserOptOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ReminderSchedule" ADD COLUMN     "quotationId" TEXT,
ALTER COLUMN "invoiceId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "ReminderSchedule_quotationId_idx" ON "ReminderSchedule"("quotationId");

-- AddForeignKey
ALTER TABLE "ReminderSchedule" ADD CONSTRAINT "ReminderSchedule_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
