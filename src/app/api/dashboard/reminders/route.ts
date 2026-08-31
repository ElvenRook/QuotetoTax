import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { tenantId } from "@/server/invoices";
import { getOverdueWithReminders } from "@/server/reminders";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/dashboard/reminders — upcoming/overdue reminders for dashboard card
export async function GET(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const businessId = await tenantId(session.user.id);
    const reminders = await getOverdueWithReminders(businessId);
    return jsonOk({ reminders });
  } catch (e) {
    return handleApiError(e);
  }
}
