import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getRecurringInvoice, updateRecurringInvoice } from "@/server/recurring-invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { recurringInvoicePatchSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "recurringInvoice:read");
    const { id } = await params;
    const recurring = await getRecurringInvoice(session.user.id, businessId, id);
    return jsonOk({ recurring });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "recurringInvoice:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);

    const parsed = recurringInvoicePatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const recurring = await updateRecurringInvoice(session.user.id, businessId, id, {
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
