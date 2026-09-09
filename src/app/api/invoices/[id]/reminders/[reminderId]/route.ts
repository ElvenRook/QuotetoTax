import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { cancelReminder } from "@/server/reminders";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// DELETE /api/invoices/[id]/reminders/[reminderId] — cancel a specific reminder
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; reminderId: string }> },
) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "invoice:delete");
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
