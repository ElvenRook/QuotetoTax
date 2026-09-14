import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { getImportJob } from "@/server/import/job-runner";
import type { JobStatus } from "@/server/import/job-runner";

// ---------------------------------------------------------------------------
// GET /api/import/status/[jobId]
// ---------------------------------------------------------------------------

/**
 * Polls the status of a background import job.
 * Returns progress counts so the UI can render a real progress bar.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> },
) {
  try {
    const { jobId } = await params;

    if (!jobId || jobId.length < 10) {
      return jsonError("Invalid job ID", 400);
    }

    // Auth check — user must be logged in
    const orgCtx = await requireOrg();

    const job = await getImportJob(jobId);
    if (!job) {
      return jsonError("Import job not found", 404);
    }

    // Security: job must belong to the user's business
    if (job.businessId !== orgCtx.businessId) {
      return jsonError("Import job not found", 404);
    }

    const progress =
      job.totalRows > 0
        ? Math.round((job.processedRows / job.totalRows) * 100)
        : 0;

    return jsonOk({
      id: job.id,
      type: job.type,
      status: job.status satisfies JobStatus,
      totalRows: job.totalRows,
      processedRows: job.processedRows,
      importedCount: job.importedCount,
      skippedExistingCount: job.skippedExistingCount,
      skippedInFileCount: job.skippedInFileCount,
      errorCount: job.errorCount,
      errors: job.errorsJson ? JSON.parse(job.errorsJson) : [],
      errorMessage: job.errorMessage,
      progress,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
