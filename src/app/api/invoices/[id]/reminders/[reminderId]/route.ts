import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { cancelReminder } from "@/server/reminders";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/invoices/[id]/reminders/[reminderId] — cancel a specific reminder
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; reminderId: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, reminderId } = await params;

    const cancelled = await cancelReminder(reminderId, businessId);

    await writeAudit({
      action: "reminder.cancelled",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { reminderId: cancelled.id },
      ip: getClientIp(req),
    });

    return jsonOk({ reminder: cancelled });
  } catch (e) {
    return handleApiError(e);
  }
}
