import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { updateRooms, type DetectedRoom } from "@/server/floor-plans";

/** PATCH /api/quotations/[id]/floor-plan/rooms — update rooms after user edits */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-rooms:${session.user.id}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    if (!Array.isArray(body.rooms)) {
      return jsonError("rooms must be an array", 400);
    }

    const rooms = body.rooms as DetectedRoom[];
    const floorPlan = await updateRooms(session.user.id, id, rooms);
    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}
