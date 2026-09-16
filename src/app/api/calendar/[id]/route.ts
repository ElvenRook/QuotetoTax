import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateCalendarEvent, deleteCalendarEvent } from "@/server/calendar";
import { calendarEventUpdateSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// PATCH /api/calendar/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:update");
    const rl = rateLimitHeaders(`calendar:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = calendarEventUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the event details", 400, parsed.error.flatten().fieldErrors);
    }
    const event = await updateCalendarEvent(session.user.id, businessId, id, parsed.data);
    await writeAudit({
      action: "calendar.event.update",
      userId: session.user.id,
      businessId,
      metadata: { eventId: id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "calendar", id });
    return jsonOk({ event });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/calendar/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:delete");
    const rl = rateLimitHeaders(`calendar:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;
    const { id } = await params;
    await deleteCalendarEvent(session.user.id, businessId, id);
    await writeAudit({
      action: "calendar.event.delete",
      userId: session.user.id,
      businessId,
      metadata: { eventId: id },
    });
    broadcast(businessId, { type: "data-changed", domain: "calendar", id });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}