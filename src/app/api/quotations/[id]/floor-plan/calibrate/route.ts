import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { updateCalibration } from "@/server/floor-plans";

const calibrateSchema = z.object({
  calibrationScalePxPerM: z.number().positive(),
  calibrationNote: z.string().default(""),
});

/** PATCH /api/quotations/[id]/floor-plan/calibrate — update calibration data */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-cal:${org.memberId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = calibrateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const scalePxPerM = parsed.data.calibrationScalePxPerM;
    const note = parsed.data.calibrationNote;

    const floorPlan = await updateCalibration(org.businessId, id, scalePxPerM, note);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.calibrated",
      metadata: { entity: "FloorPlan", entityId: id, scalePxPerM, noteLength: note.length },
    });

    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}
