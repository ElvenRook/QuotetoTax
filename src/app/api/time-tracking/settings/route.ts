import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import {
  getOrCreateTimeTrackingSettings,
  updateTimeTrackingSettings,
  type TimeTrackingSettingsData,
} from "@/server/time-tracking";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { timeTrackingSettingsPatchSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

function serializeSettings(settings: TimeTrackingSettingsData) {
  return {
    ...settings,
    defaultLabourRatePence: settings.defaultLabourRatePence?.toString() ?? null,
    gdprConsentAt: settings.gdprConsentAt?.toISOString() ?? null,
  };
}

// GET /api/time-tracking/settings
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");

    const settings = await getOrCreateTimeTrackingSettings(orgCtx.businessId);
    return jsonOk(serializeSettings(settings));
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/time-tracking/settings
export async function PATCH(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = timeTrackingSettingsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const settings = await updateTimeTrackingSettings(orgCtx.businessId, parsed.data);
    return jsonOk(serializeSettings(settings));
  } catch (e) {
    return handleApiError(e);
  }
}
