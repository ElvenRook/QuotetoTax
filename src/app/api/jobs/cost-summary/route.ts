import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCostSummary } from "@/server/job-costing";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/jobs/cost-summary
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "job:read");
    const summary = await getCostSummary(orgCtx.businessId);
    return jsonOk(summary);
  } catch (e) {
    return handleApiError(e);
  }
}
