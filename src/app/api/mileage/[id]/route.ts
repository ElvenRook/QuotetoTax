import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { updateMileageLog, deleteMileageLog } from "@/server/mileage";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimit } from "@/server/rate-limit";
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
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `mileage:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 60, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = updateMileageSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid mileage entry", 400, parsed.error.flatten().fieldErrors);
    }

    const updateData: Parameters<typeof updateMileageLog>[2] = {};
    if (parsed.data.date) updateData.date = new Date(parsed.data.date);
    if (parsed.data.fromAddress) updateData.fromAddress = parsed.data.fromAddress;
    if (parsed.data.toAddress) updateData.toAddress = parsed.data.toAddress;
    if (parsed.data.purpose) updateData.purpose = parsed.data.purpose;
    if (parsed.data.distanceMiles !== undefined) updateData.distanceMiles = parsed.data.distanceMiles;
    if (parsed.data.vehicleType) updateData.vehicleType = parsed.data.vehicleType;
    if (parsed.data.notes !== undefined) updateData.notes = parsed.data.notes;

    const log = await updateMileageLog(session.user.id, id, updateData);

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "mileage.update",
      userId: session.user.id,
      businessId,
      metadata: { logId: log.id },
      ip: getClientIp(req),
    });

    return jsonOk({ log });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/mileage/[id]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `mileage:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    await deleteMileageLog(session.user.id, id);

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "mileage.delete",
      userId: session.user.id,
      businessId,
      metadata: { logId: id },
      ip: getClientIp(req),
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
