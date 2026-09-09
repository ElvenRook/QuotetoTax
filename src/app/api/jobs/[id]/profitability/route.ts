import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getJobForOwner } from "@/server/job-costing";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/jobs/[id]/profitability
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { businessId, role } = await requireOrg();
    authorize(role, "job:read");
    const { id } = await params;
    const job = await getJobForOwner(businessId, id);

    return jsonOk({
      jobId: job.id,
      title: job.title,
      invoiceTotalPence: job.invoiceTotalPence,
      totalCostsPence: job.totalCostsPence,
      profitPence: job.profitPence,
      profitMarginBp: job.profitMarginBp,
      costBreakdown: job.costEntries.reduce(
        (acc, e) => {
          acc[e.type] = (acc[e.type] ?? 0) + e.amountPence;
          return acc;
        },
        {} as Record<string, number>,
      ),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
