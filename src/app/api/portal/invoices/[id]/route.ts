import { NextRequest } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { getPortalInvoiceDetail } from "@/server/portal-queries";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";

/**
 * GET /api/portal/invoices/[id]
 *
 * Returns full invoice detail for the authenticated client.
 * Strict tenant isolation: the invoice must belong to this client's business.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const { id } = await params;
    const invoice = await getPortalInvoiceDetail(ctx.clientId, ctx.businessId, id);
    return jsonOk({ invoice });
  } catch (e) {
    if (e instanceof Error && e.message === "Invoice not found") {
      return jsonError("Invoice not found", 404);
    }
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
