import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { listCalendarItems, createCalendarEvent } from "@/server/calendar";
import { tenantId } from "@/server/quotations";
import { calendarEventSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/calendar?from=yyyy-mm-dd&to=yyyy-mm-dd
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");
    if (!from || !to) return jsonError("Missing from/to date range", 400);
    const items = await listCalendarItems(session.user.id, from, to);
    return jsonOk({ items });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/calendar
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const body = await readJson(req);
    const parsed = calendarEventSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the event details", 400, parsed.error.flatten().fieldErrors);
    }
    const event = await createCalendarEvent(session.user.id, parsed.data);
    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "calendar.event.create",
      userId: session.user.id,
      businessId,
      metadata: { eventId: event.id },
      ip: getClientIp(req),
    });
    return jsonOk({ event }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}