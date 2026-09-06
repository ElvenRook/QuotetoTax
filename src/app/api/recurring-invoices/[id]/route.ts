import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getRecurringInvoice, updateRecurringInvoice } from "@/server/recurring-invoices";
import { requireBusinessId } from "@/server/business-id";
import { getClientIp, handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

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

    const recurring = await updateRecurringInvoice(session.user.id, id, {
      title: typeof body.title === "string" ? body.title : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      clientId: body.clientId !== undefined ? (body.clientId as string | null) : undefined,
      isCisReverseCharge: typeof body.isCisReverseCharge === "boolean" ? body.isCisReverseCharge : undefined,
      frequency: typeof body.frequency === "string" ? (body.frequency as "WEEKLY" | "MONTHLY" | "QUARTERLY" | "ANNUALLY") : undefined,
      interval: typeof body.interval === "number" ? body.interval : undefined,
      dayOfMonth: body.dayOfMonth !== undefined ? (body.dayOfMonth as number | null) : undefined,
      endAfterCount: body.endAfterCount !== undefined ? (body.endAfterCount as number | null) : undefined,
      endAt: body.endAt !== undefined ? (body.endAt as string | null) : undefined,
      remindDaysBefore: typeof body.remindDaysBefore === "number" ? body.remindDaysBefore : undefined,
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
