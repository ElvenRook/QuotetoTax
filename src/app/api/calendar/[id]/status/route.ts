import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateEventStatus } from "@/server/calendar";
import { calendarEventStatusSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/calendar/[id]/status
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:update");
    const rl = rateLimitHeaders(`calendar:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = calendarEventStatusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);
    }
    const event = await updateEventStatus(session.user.id, businessId, id, parsed.data.status);
    await writeAudit({
      action: "calendar.event.status",
      userId: session.user.id,
      businessId,
      metadata: { eventId: id, status: parsed.data.status },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "calendar", id: event.id });
    return jsonOk({ event });
  } catch (e) {
    return handleApiError(e);
  }
}
