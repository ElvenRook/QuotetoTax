import { NextRequest } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { getPortalInvoices } from "@/server/portal-queries";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";

/**
 * GET /api/portal/invoices
 *
 * Returns all non-draft invoices for the authenticated client.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const invoices = await getPortalInvoices(ctx.clientId, ctx.businessId);
    return jsonOk({ invoices });
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
