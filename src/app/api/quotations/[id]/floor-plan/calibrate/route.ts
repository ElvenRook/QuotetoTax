import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { updateCalibration } from "@/server/floor-plans";

/** PATCH /api/quotations/[id]/floor-plan/calibrate — update calibration data */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-cal:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const scalePxPerM = body.calibrationScalePxPerM;
    if (typeof scalePxPerM !== "number" || scalePxPerM <= 0) {
      return jsonError("calibrationScalePxPerM must be a positive number", 400);
    }

    const note = typeof body.calibrationNote === "string" ? body.calibrationNote : "";

    const floorPlan = await updateCalibration(session.user.id, id, scalePxPerM, note);
    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}
