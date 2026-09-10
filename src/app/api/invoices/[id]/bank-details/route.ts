import { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/server/api-utils";
import { requirePortalSession } from "@/server/portal-auth";
import { getBankTransferDetails } from "@/server/stripe/bank-details";
import { db } from "@/server/db";

/**
 * GET /api/invoices/[id]/bank-details
 * Returns manual bank transfer details for an invoice.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Not authenticated", 401);

    const { id: invoiceId } = await params;

    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, businessId: ctx.businessId, clientId: ctx.clientId },
    });

    if (!invoice) {
      return jsonError("Invoice not found", 404);
    }

    if (invoice.status !== "SENT" && invoice.status !== "OVERDUE") {
      return jsonError("Bank details not available for this invoice", 400);
    }

    const bankDetails = await getBankTransferDetails(ctx.businessId, invoice.invoiceNumber);
    if (!bankDetails) {
      return jsonError("Bank transfer details not configured", 404);
    }

    return jsonOk({
      bankDetails,
      invoiceNumber: invoice.invoiceNumber,
      grandTotalPence: invoice.grandTotalPence !== null ? Number(invoice.grandTotalPence) : 0,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
