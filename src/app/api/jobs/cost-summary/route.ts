import { requireApiUser } from "@/server/session";
import { getCostSummary } from "@/server/job-costing";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/jobs/cost-summary
export async function GET() {
  try {
    const session = await requireApiUser();
    const summary = await getCostSummary(session.user.id);
    return jsonOk(summary);
  } catch (e) {
    return handleApiError(e);
  }
}
