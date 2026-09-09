import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, updateFloorPlanStatus, saveDetectedRooms } from "@/server/floor-plans";
import { detectRoomsFromFloorPlan } from "@/server/ai/floor-plan";

/** POST /api/quotations/[id]/floor-plan/detect — trigger AI room detection */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    // Rate limit: 5 detections per minute (AI calls are expensive)
    const rl = rateLimitHeaders(`floor-plan-detect:${session.user.id}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const floorPlan = await getFloorPlan(session.user.id, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);

    const body = await readJson(req);
    const calibrationScale = typeof body.calibrationScalePxPerM === "number" ? body.calibrationScalePxPerM : undefined;

    await updateFloorPlanStatus(floorPlan.id, "DETECTING");

    try {
      const result = await detectRoomsFromFloorPlan(floorPlan, calibrationScale);

      await saveDetectedRooms(floorPlan.id, result.rooms, result.model, result.raw);

      await writeAudit({
        userId: session.user.id,
        action: "floor_plan.detected",
        metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id, roomCount: result.rooms.length, model: result.model },
      });

      return jsonOk({
        rooms: result.rooms,
        model: result.model,
        status: "READY",
      });
    } catch (e) {
      await updateFloorPlanStatus(floorPlan.id, "FAILED");
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  }
}
