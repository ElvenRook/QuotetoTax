import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateMileageLog, deleteMileageLog } from "@/server/mileage";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const updateMileageSchema = z.object({
  date: z.string().min(1).optional(),
  fromAddress: z.string().min(1).max(500).optional(),
  toAddress: z.string().min(1).max(500).optional(),
  purpose: z.string().min(1).max(500).optional(),
  distanceMiles: z.number().positive().max(10_000).optional(),
  vehicleType: z.enum(["car", "motorcycle", "bicycle"]).optional(),
  notes: z.string().max(2000).nullable().optional(),
});

// PATCH /api/mileage/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "mileage:update");
    const { id } = await params;

    const bucketKey = `mileage:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = updateMileageSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid mileage entry", 400, parsed.error.flatten().fieldErrors);
    }

    const updateData: Parameters<typeof updateMileageLog>[3] = {};
    if (parsed.data.date) updateData.date = new Date(parsed.data.date);
    if (parsed.data.fromAddress) updateData.fromAddress = parsed.data.fromAddress;
    if (parsed.data.toAddress) updateData.toAddress = parsed.data.toAddress;
    if (parsed.data.purpose) updateData.purpose = parsed.data.purpose;
    if (parsed.data.distanceMiles !== undefined) updateData.distanceMiles = parsed.data.distanceMiles;
    if (parsed.data.vehicleType) updateData.vehicleType = parsed.data.vehicleType;
    if (parsed.data.notes !== undefined) updateData.notes = parsed.data.notes;

    const log = await updateMileageLog(session.user.id, businessId, id, updateData);

    await writeAudit({
      action: "mileage.update",
      userId: session.user.id,
      businessId,
      metadata: { logId: log.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "mileage", id: log.id });
    return jsonOk({ log });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/mileage/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "mileage:delete");
    const { id } = await params;

    const bucketKey = `mileage:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    await deleteMileageLog(session.user.id, businessId, id);

    await writeAudit({
      action: "mileage.delete",
      userId: session.user.id,
      businessId,
      metadata: { logId: id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "mileage", id });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
