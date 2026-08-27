import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { resumeRecurringInvoice } from "@/server/recurring-invoices";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const recurring = await resumeRecurringInvoice(session.user.id, id);

    await writeAudit({
      action: "recurring-invoice.resume",
      userId: session.user.id,
      metadata: { recurringInvoiceId: id, title: recurring.title },
      ip: getClientIp(_req),
    });
    return jsonOk({ recurring });
  } catch (e) {
    return handleApiError(e);
  }
}
