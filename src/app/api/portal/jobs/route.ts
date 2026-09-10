import { NextRequest } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { getPortalJobs } from "@/server/portal-queries";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";

/**
 * GET /api/portal/jobs
 *
 * Returns calendar events (jobs) for the authenticated client.
 * Includes both past and upcoming events.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const jobs = await getPortalJobs(ctx.clientId, ctx.businessId);
    return jsonOk({ jobs });
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
