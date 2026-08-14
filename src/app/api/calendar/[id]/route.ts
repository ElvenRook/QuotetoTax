import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { updateCalendarEvent, deleteCalendarEvent } from "@/server/calendar";
import { calendarEventUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// PATCH /api/calendar/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);
    const parsed = calendarEventUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the event details", 400, parsed.error.flatten().fieldErrors);
    }
    const event = await updateCalendarEvent(session.user.id, id, parsed.data);
    await writeAudit({
      action: "calendar.event.update",
      userId: session.user.id,
      metadata: { eventId: id },
      ip: getClientIp(req),
    });
    return jsonOk({ event });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/calendar/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    await deleteCalendarEvent(session.user.id, id);
    await writeAudit({
      action: "calendar.event.delete",
      userId: session.user.id,
      metadata: { eventId: id },
    });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}