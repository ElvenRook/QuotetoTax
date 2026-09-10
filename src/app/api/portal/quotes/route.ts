import { NextRequest } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { getPortalQuotations } from "@/server/portal-queries";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";

/**
 * GET /api/portal/quotes
 *
 * Returns all non-draft quotations for the authenticated client.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const quotes = await getPortalQuotations(ctx.clientId, ctx.businessId);
    return jsonOk({ quotes });
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
