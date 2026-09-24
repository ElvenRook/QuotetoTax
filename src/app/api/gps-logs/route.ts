import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createGpsLog, listGpsLogs } from "@/server/time-tracking";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const gpsLogCreateSchema = z.object({
  timeEntryId: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).optional(),
});

// GET /api/gps-logs?timeEntryId=...
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:read");

    const url = new URL(req.url);
    const timeEntryId = url.searchParams.get("timeEntryId");
    if (!timeEntryId) {
      return handleApiError(new Error("timeEntryId is required"));
    }

    const logs = await listGpsLogs(orgCtx.businessId, timeEntryId);
    return jsonOk({ logs });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/gps-logs
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = gpsLogCreateSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const log = await createGpsLog(
      orgCtx.businessId,
      parsed.data.timeEntryId,
      parsed.data.latitude,
      parsed.data.longitude,
      parsed.data.accuracy,
    );
    return jsonOk(log, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
