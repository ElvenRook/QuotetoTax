import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listCalendarItems, createCalendarEvent } from "@/server/calendar";
import { calendarEventSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/calendar?from=yyyy-mm-dd&to=yyyy-mm-dd
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId, activeTeamId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:read");
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");
    if (!from || !to) return jsonError("Missing from/to date range", 400);
    const items = await listCalendarItems(session.user.id, businessId, from, to, activeTeamId);
    return jsonOk({ items });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/calendar
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:create");
    const rl = rateLimitHeaders(`calendar:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;
    const body = await readJson(req);
    const parsed = calendarEventSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the event details", 400, parsed.error.flatten().fieldErrors);
    }
    const event = await createCalendarEvent(session.user.id, businessId, parsed.data);
    await writeAudit({
      action: "calendar.event.create",
      userId: session.user.id,
      businessId,
      metadata: { eventId: event.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "calendar", id: event.id });
    return jsonOk({ event }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}