import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getRecurringInvoice, updateRecurringInvoice } from "@/server/recurring-invoices";
import { requireBusinessId } from "@/server/business-id";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { recurringInvoicePatchSchema } from "@/lib/validators";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const recurring = await getRecurringInvoice(session.user.id, id);
    return jsonOk({ recurring });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);

    const parsed = recurringInvoicePatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const recurring = await updateRecurringInvoice(session.user.id, id, {
      title: parsed.data.title,
      description: parsed.data.description,
      clientId: parsed.data.clientId,
      isCisReverseCharge: parsed.data.isCisReverseCharge,
      frequency: parsed.data.frequency,
      interval: parsed.data.interval,
      dayOfMonth: parsed.data.dayOfMonth,
      endAfterCount: parsed.data.endAfterCount,
      endAt: parsed.data.endAt,
      remindDaysBefore: parsed.data.remindDaysBefore,
    });

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "recurring-invoice.update",
      userId: session.user.id,
      businessId,
      metadata: { recurringInvoiceId: id, title: recurring.title },
      ip: getClientIp(req),
    });
    return jsonOk({ recurring });
  } catch (e) {
    return handleApiError(e);
  }
}
