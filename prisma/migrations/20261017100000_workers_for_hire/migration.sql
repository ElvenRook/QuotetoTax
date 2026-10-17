-- CreateEnum
CREATE TYPE "WorkerStatus" AS ENUM ('UNDETERMINED', 'SELF_EMPLOYED', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "CisRateBand" AS ENUM ('STANDARD', 'HIGHER', 'GROSS');

-- CreateEnum
CREATE TYPE "WorkerRegime" AS ENUM ('CIS_SUBCONTRACTOR', 'PAYE_CASUAL');

-- CreateEnum
CREATE TYPE "WorkerRateUnit" AS ENUM ('HOUR', 'DAY', 'WEEK', 'JOB');

-- CreateEnum
CREATE TYPE "WorkerPaymentStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED');

-- AlterTable
ALTER TABLE "JobCostEntry" ADD COLUMN     "workerId" TEXT;

-- CreateTable
CREATE TABLE "Worker" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "city" TEXT,
    "county" TEXT,
    "postcode" TEXT,
    "status" "WorkerStatus" NOT NULL DEFAULT 'UNDETERMINED',
    "utr" TEXT,
    "nationalInsuranceNumber" TEXT,
    "verificationReference" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "cisRateBand" "CisRateBand",
    "defaultRatePence" BIGINT,
    "defaultRateUnit" "WorkerRateUnit",
    "rightToWorkCheckedAt" TIMESTAMP(3),
    "notes" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Worker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerStatusAssessment" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "answersJson" TEXT NOT NULL,
    "outcome" "WorkerStatus" NOT NULL,
    "disclaimerAcceptedAt" TIMESTAMP(3) NOT NULL,
    "cestUrl" TEXT,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessedById" TEXT,

    CONSTRAINT "WorkerStatusAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerShift" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "jobId" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "hours" DOUBLE PRECISION NOT NULL,
    "ratePenceAtTime" BIGINT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkerShift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerPayment" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "organizationId" TEXT,
    "jobId" TEXT,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "regime" "WorkerRegime" NOT NULL,
    "grossPence" BIGINT NOT NULL,
    "cisDisregardsPence" BIGINT NOT NULL DEFAULT 0,
    "cisRateBp" INTEGER,
    "cisDeductionPence" BIGINT NOT NULL DEFAULT 0,
    "netPence" BIGINT NOT NULL,
    "status" "WorkerPaymentStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "method" TEXT,
    "jobCostEntryId" TEXT,
    "expenseId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkerPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkerPaymentShift" (
    "paymentId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,

    CONSTRAINT "WorkerPaymentShift_pkey" PRIMARY KEY ("paymentId","shiftId")
);

-- CreateIndex
CREATE INDEX "Worker_businessId_name_idx" ON "Worker"("businessId", "name");

-- CreateIndex
CREATE INDEX "Worker_businessId_deletedAt_idx" ON "Worker"("businessId", "deletedAt");

-- CreateIndex
CREATE INDEX "Worker_organizationId_idx" ON "Worker"("organizationId");

-- CreateIndex
CREATE INDEX "WorkerStatusAssessment_workerId_assessedAt_idx" ON "WorkerStatusAssessment"("workerId", "assessedAt");

-- CreateIndex
CREATE INDEX "WorkerStatusAssessment_businessId_idx" ON "WorkerStatusAssessment"("businessId");

-- CreateIndex
CREATE INDEX "WorkerStatusAssessment_organizationId_idx" ON "WorkerStatusAssessment"("organizationId");

-- CreateIndex
CREATE INDEX "WorkerShift_businessId_date_idx" ON "WorkerShift"("businessId", "date");

-- CreateIndex
CREATE INDEX "WorkerShift_workerId_date_idx" ON "WorkerShift"("workerId", "date");

-- CreateIndex
CREATE INDEX "WorkerShift_jobId_idx" ON "WorkerShift"("jobId");

-- CreateIndex
CREATE INDEX "WorkerShift_organizationId_idx" ON "WorkerShift"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkerPayment_jobCostEntryId_key" ON "WorkerPayment"("jobCostEntryId");

-- CreateIndex
CREATE INDEX "WorkerPayment_businessId_status_idx" ON "WorkerPayment"("businessId", "status");

-- CreateIndex
CREATE INDEX "WorkerPayment_businessId_paidAt_idx" ON "WorkerPayment"("businessId", "paidAt");

-- CreateIndex
CREATE INDEX "WorkerPayment_workerId_idx" ON "WorkerPayment"("workerId");

-- CreateIndex
CREATE INDEX "WorkerPayment_organizationId_idx" ON "WorkerPayment"("organizationId");

-- CreateIndex
CREATE INDEX "WorkerPaymentShift_shiftId_idx" ON "WorkerPaymentShift"("shiftId");

-- CreateIndex
CREATE INDEX "JobCostEntry_workerId_idx" ON "JobCostEntry"("workerId");

-- AddForeignKey
ALTER TABLE "JobCostEntry" ADD CONSTRAINT "JobCostEntry_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Worker" ADD CONSTRAINT "Worker_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Worker" ADD CONSTRAINT "Worker_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerStatusAssessment" ADD CONSTRAINT "WorkerStatusAssessment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerStatusAssessment" ADD CONSTRAINT "WorkerStatusAssessment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerStatusAssessment" ADD CONSTRAINT "WorkerStatusAssessment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerShift" ADD CONSTRAINT "WorkerShift_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerShift" ADD CONSTRAINT "WorkerShift_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerShift" ADD CONSTRAINT "WorkerShift_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerPayment" ADD CONSTRAINT "WorkerPayment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerPayment" ADD CONSTRAINT "WorkerPayment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerPayment" ADD CONSTRAINT "WorkerPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerPaymentShift" ADD CONSTRAINT "WorkerPaymentShift_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "WorkerPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkerPaymentShift" ADD CONSTRAINT "WorkerPaymentShift_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "WorkerShift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

