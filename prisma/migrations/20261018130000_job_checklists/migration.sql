-- PM-2 job checklists: grouped tasks (checklistName) with template provenance,
-- reusable per-business checklist templates as settings JSON, and the
-- GENERATE_CHECKLIST AI action for scope-to-checklist drafts.

-- AlterTable
ALTER TABLE "JobTask" ADD COLUMN "checklistName" TEXT;
ALTER TABLE "JobTask" ADD COLUMN "checklistTemplateId" TEXT;

-- CreateIndex
CREATE INDEX "JobTask_jobId_checklistName_idx" ON "JobTask"("jobId", "checklistName");

-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN "checklistTemplatesJson" TEXT;

-- AlterEnum (PG >= 12 allows ADD VALUE in a transaction when unused in it)
ALTER TYPE "AiGenerationType" ADD VALUE 'GENERATE_CHECKLIST';
