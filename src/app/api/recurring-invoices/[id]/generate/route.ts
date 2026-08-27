import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { generateInvoiceFromRecurring } from "@/server/recurring-invoices";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const result = await generateInvoiceFromRecurring(session.user.id, id);

    await writeAudit({
      action: "recurring-invoice.generate",
      userId: session.user.id,
      metadata: { recurringInvoiceId: id, invoiceId: result.invoiceId, invoiceNumber: result.invoiceNumber },
      ip: getClientIp(_req),
    });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
