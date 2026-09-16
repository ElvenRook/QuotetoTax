import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listMileageLogs, createMileageLog } from "@/server/mileage";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const createMileageSchema = z.object({
  date: z.string().min(1),
  fromAddress: z.string().min(1).max(500),
  toAddress: z.string().min(1).max(500),
  purpose: z.string().min(1).max(500),
  distanceMiles: z.number().positive().max(10_000),
  vehicleType: z.enum(["car", "motorcycle", "bicycle"]).optional(),
  notes: z.string().max(2000).optional(),
});

// GET /api/mileage?startDate=...&endDate=...&vehicleType=...&year=2026
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "mileage:read");
    const url = new URL(req.url);

    const startDateParam = url.searchParams.get("startDate");
    const endDateParam = url.searchParams.get("endDate");
    const vehicleType = url.searchParams.get("vehicleType") ?? undefined;
    const yearParam = url.searchParams.get("year");

    const filters: {
      startDate?: Date;
      endDate?: Date;
      vehicleType?: string;
      year?: number;
    } = {};

    if (startDateParam) {
      const d = new Date(startDateParam);
      if (isNaN(d.getTime())) return jsonError("Invalid startDate", 400);
      filters.startDate = d;
    }
    if (endDateParam) {
      const d = new Date(endDateParam);
      if (isNaN(d.getTime())) return jsonError("Invalid endDate", 400);
      filters.endDate = d;
    }
    if (vehicleType) {
      if (!["car", "motorcycle", "bicycle"].includes(vehicleType)) {
        return jsonError("Invalid vehicleType", 400);
      }
      filters.vehicleType = vehicleType;
    }
    if (yearParam) {
      const y = Number(yearParam);
      if (!Number.isFinite(y) || y < 2000 || y > 2100) {
        return jsonError("Invalid year", 400);
      }
      filters.year = y;
    }

    const logs = await listMileageLogs(session.user.id, businessId, filters);
    return jsonOk({ logs });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/mileage — create a mileage log entry
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "mileage:create");

    const bucketKey = `mileage:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = createMileageSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid mileage entry", 400, parsed.error.flatten().fieldErrors);
    }

    const log = await createMileageLog(session.user.id, businessId, {
      date: new Date(parsed.data.date),
      fromAddress: parsed.data.fromAddress,
      toAddress: parsed.data.toAddress,
      purpose: parsed.data.purpose,
      distanceMiles: parsed.data.distanceMiles,
      vehicleType: parsed.data.vehicleType,
      notes: parsed.data.notes,
    });

    await writeAudit({
      action: "mileage.create",
      userId: session.user.id,
      businessId,
      metadata: { logId: log.id, distanceMiles: log.distanceMiles },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "mileage", id: log.id });
    return jsonOk({ log }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
