import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { geocodeAddresses } from "@/server/postcode-lookup";
import { haversineDistanceKm, roadDistanceMiles } from "@/lib/distance";
import { z } from "zod";

const distanceSchema = z.object({
  from: z.string().min(1).max(500),
  to: z.string().min(1).max(500),
});

// POST /api/distance — calculate distance between two addresses
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session } = orgCtx;
    authorizeOrg(orgCtx, "mileage:read");

    const bucketKey = `distance:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = distanceSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const from = parsed.data.from.trim();
    const to = parsed.data.to.trim();

    // Geocode both addresses
    const points = await geocodeAddresses([from, to]);
    const fromPoint = points[0];
    const toPoint = points[1];

    if (!fromPoint || !toPoint) {
      const failed = !fromPoint ? "from" : "to";
      return jsonOk({
        distanceMiles: null,
        distanceKm: null,
        from: fromPoint,
        to: toPoint,
        method: "manual" as const,
        error: `Could not resolve ${failed} address. Enter distance manually.`,
      });
    }

    // Calculate distance
    const straightLineKm = haversineDistanceKm(fromPoint.lat, fromPoint.lng, toPoint.lat, toPoint.lng);
    const distanceMiles = roadDistanceMiles(straightLineKm);
    const distanceKm = Math.round(straightLineKm * 10) / 10;

    return jsonOk({
      distanceMiles,
      distanceKm,
      from: fromPoint,
      to: toPoint,
      method: "auto" as const,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
