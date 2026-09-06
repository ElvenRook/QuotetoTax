import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { cancelReminder } from "@/server/reminders";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// DELETE /api/invoices/[id]/reminders/[reminderId] — cancel a specific reminder
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; reminderId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { id, reminderId } = await params;
    const businessId = await requireBusinessId(session.user.id);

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
