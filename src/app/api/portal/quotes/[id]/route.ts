import { NextRequest } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { getPortalQuotationDetail } from "@/server/portal-queries";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";

/**
 * GET /api/portal/quotes/[id]
 *
 * Returns full quotation detail for the authenticated client.
 * Strict tenant isolation: the quotation must belong to this client's business.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const { id } = await params;
    const quote = await getPortalQuotationDetail(ctx.clientId, ctx.businessId, id);
    return jsonOk({ quote });
  } catch (e) {
    if (e instanceof Error && e.message === "Quotation not found") {
      return jsonError("Quotation not found", 404);
    }
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
