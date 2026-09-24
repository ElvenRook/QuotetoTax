import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, updateFloorPlanStatus, saveDetectedRooms } from "@/server/floor-plans";
import { detectRoomsFromFloorPlan } from "@/server/ai/floor-plan";

const detectSchema = z.object({
  calibrationScalePxPerM: z.number().nullish(),
  calibrationNote: z.string().optional(),
});

/** POST /api/quotations/[id]/floor-plan/detect — trigger AI room detection */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;

    // Rate limit: 5 detections per minute (AI calls are expensive)
    const rl = rateLimitHeaders(`floor-plan-detect:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) return rl;

    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);

    const body = await readJson(req);
    const parsed = detectSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const calibrationScale = parsed.data.calibrationScalePxPerM ?? undefined;
    const calibrationNote = parsed.data.calibrationNote;

    await updateFloorPlanStatus(floorPlan.id, "DETECTING");

    try {
      const result = await detectRoomsFromFloorPlan(floorPlan, calibrationScale);

      await saveDetectedRooms(floorPlan.id, result.rooms, result.model, result.raw);

      // Persist calibration note if provided
      if (calibrationNote !== undefined || calibrationScale !== undefined) {
        const { updateCalibration } = await import("@/server/floor-plans");
        await updateCalibration(
          org.businessId,
          floorPlan.id,
          calibrationScale ?? floorPlan.calibrationScalePxPerM ?? 0,
          calibrationNote ?? "",
        );
      }

      await writeAudit({
        userId: org.session.user.id,
        businessId: org.businessId,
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
