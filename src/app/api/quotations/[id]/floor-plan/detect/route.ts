import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, updateFloorPlanStatus, saveDetectedRooms } from "@/server/floor-plans";
import { detectRoomsFromFloorPlan } from "@/server/ai/floor-plan";
import { assertAiDailyQuota, recordAiGeneration } from "@/server/ai/service";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";
import { db } from "@/server/db";
import { isAiConfigured } from "@/lib/env";

const detectSchema = z.object({
  calibrationScalePxPerM: z.number().finite().min(0).max(100_000).nullish(),
  calibrationNote: z.string().max(500).optional(),
});

/** POST /api/quotations/[id]/floor-plan/detect — trigger AI room detection */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;
    const ip = getClientIp(req) ?? "unknown";

    // Rate limit: 5 detections per minute (AI calls are expensive). A rejected
    // burst is a cost-abuse signal (§15 AI-02) — weigh it into the guard.
    const rl = rateLimitHeaders(`floor-plan-detect:${org.memberId}`, { limit: 5, windowMs: 60_000 });
    if (rl) {
      guardNote(guardKeyForIp(ip), "ai-spike");
      return rl;
    }

    // Behavioural guard — this route calls the vision provider directly.
    const guard = guardCheck(guardKeyForIp(ip), { route: "/api/quotations/[id]/floor-plan/detect" });
    if (!guard.allow) {
      await writeAudit({ action: "ai.guard_blocked", businessId: org.businessId, ip, metadata: { level: guard.level, route: "floor-plan-detect" } });
      return NextResponse.json(
        { ok: false, error: guard.message },
        { status: guard.status, headers: guard.headers },
      );
    }

    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);

    const body = await readJson(req);
    const parsed = detectSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const calibrationScale = parsed.data.calibrationScalePxPerM ?? undefined;
    const calibrationNote = parsed.data.calibrationNote;

    // §15 AI-01 — privacy mode promises the floor plan image never leaves the
    // machine. Fail closed BEFORE the status flips to DETECTING, so the plan
    // is never left stuck in a detecting state that can never complete.
    const settings = await db.businessSettings.findUnique({
      where: { businessId: org.businessId },
      select: { aiPrivacyMode: true },
    });
    if (settings?.aiPrivacyMode) {
      return jsonError(
        "AI room detection is off while privacy mode is on — the floor plan image would be sent to an external provider. Turn off privacy mode in Settings → Privacy first.",
        409,
      );
    }

    // §15 AI-02 — per-tenant daily budget (detection is always a paid vision
    // call; offline generation does not exist on this route).
    if (isAiConfigured()) {
      await assertAiDailyQuota(org.businessId, { userId: org.session.user.id, ip });
    }

    await updateFloorPlanStatus(floorPlan.id, "DETECTING");

    try {
      const result = await detectRoomsFromFloorPlan(floorPlan, calibrationScale);

      await saveDetectedRooms(floorPlan.id, result.rooms, result.model, result.raw);

      // §15 AI-03 — vision calls are billable: record them on AiGeneration.
      await recordAiGeneration({
        businessId: org.businessId,
        quotationId: id,
        userId: org.session.user.id,
        type: "DETECT_FLOOR_PLAN",
        model: result.model,
        prompt: result.prompt.slice(0, 200_000),
        rawResponse: result.raw.slice(0, 200_000),
        validated: JSON.stringify(result.rooms).slice(0, 200_000),
        status: "SUCCESS",
      });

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
      // §15 AI-03 — failures are billable attempts too, but only when a
      // provider was actually reachable to be called.
      if (isAiConfigured()) {
        await recordAiGeneration({
          businessId: org.businessId,
          quotationId: id,
          userId: org.session.user.id,
          type: "DETECT_FLOOR_PLAN",
          model: "vision-ai",
          prompt: JSON.stringify({ kind: "floor-plan-detect", floorPlanId: floorPlan.id, calibrationScalePxPerM: calibrationScale ?? null }),
          status: "MODEL_ERROR",
          errorCode: e instanceof Error && /validation/i.test(e.message) ? "validation_failed" : "model_error",
        });
      }
      await updateFloorPlanStatus(floorPlan.id, "FAILED");
      throw e;
    }
  } catch (e) {
    return handleApiError(e);
  }
}
