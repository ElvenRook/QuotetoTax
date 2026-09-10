import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getOverdueWithReminders } from "@/server/reminders";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/dashboard/reminders — upcoming/overdue reminders for dashboard card
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const reminders = await getOverdueWithReminders(businessId);
    return jsonOk({ reminders });
  } catch (e) {
    return handleApiError(e);
  }
}
