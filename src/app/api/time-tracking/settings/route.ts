import { NextRequest } from "next/server";
import { db } from "@/server/db";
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

type GeofenceSite = { jobId: string; latitude: number; longitude: number } | null;

/**
 * Resolve a job's geocoded site point. Lazy: geocodes from the job's site
 * postcode when the coordinates are missing, then caches on the job row.
 */
async function resolveGeofenceSite(businessId: string, jobId?: string): Promise<GeofenceSite> {
  if (!jobId) return null;

  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    select: {
      id: true,
      siteLatitude: true,
      siteLongitude: true,
      siteGeocodedAt: true,
      quotation: {
        select: { sitePostcode: true, siteAddressLine1: true, siteCity: true },
      },
    },
  });
  if (!job) return null;

  if (job.siteLatitude !== null && job.siteLongitude !== null) {
    return { jobId: job.id, latitude: job.siteLatitude, longitude: job.siteLongitude };
  }

  const postcode = job.quotation?.sitePostcode?.trim();
  const query = [job.quotation?.siteAddressLine1, job.quotation?.siteCity, postcode]
    .filter(Boolean)
    .join(", ");
  if (!query) return null;

  try {
    const { geocodeAddresses } = await import("@/server/postcode-lookup");
    const [point] = await geocodeAddresses([query]);
    if (!point) return null;
    await db.jobCosting.update({
      where: { id: job.id },
      data: { siteLatitude: point.lat, siteLongitude: point.lng, siteGeocodedAt: new Date() },
    });
    return { jobId: job.id, latitude: point.lat, longitude: point.lng };
  } catch {
    return null;
  }
}

// GET /api/time-tracking/settings?jobId=... (jobId optionally resolves the geofence site)
export async function GET(req?: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");

    const settings = await getOrCreateTimeTrackingSettings(orgCtx.businessId);
    const jobId = req ? new URL(req.url).searchParams.get("jobId") ?? undefined : undefined;
    const geofenceSite = await resolveGeofenceSite(orgCtx.businessId, jobId);
    return jsonOk({ ...serializeSettings(settings), geofenceSite });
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
