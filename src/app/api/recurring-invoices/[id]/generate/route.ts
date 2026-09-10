import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { generateInvoiceFromRecurring } from "@/server/recurring-invoices";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`recurring-gen:${session.user.id}`, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const result = await generateInvoiceFromRecurring(session.user.id, id);

    await writeAudit({
      action: "recurring-invoice.generate",
      userId: session.user.id,
      businessId,
      metadata: { recurringInvoiceId: id, invoiceId: result.invoiceId, invoiceNumber: result.invoiceNumber },
      ip: getClientIp(_req),
    });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
