import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getSupplier, updateSupplier, deleteSupplier } from "@/server/suppliers";
import { z } from "zod";

const UpdateSupplierSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  contactName: z.string().max(200).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  addressLine1: z.string().max(200).optional().nullable(),
  addressLine2: z.string().max(200).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  county: z.string().max(100).optional().nullable(),
  postcode: z.string().max(20).optional().nullable(),
  website: z.string().url().optional().nullable(),
  vatNumber: z.string().max(30).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

/** GET /api/suppliers/[id] — get a supplier */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "client:read");
    const { id } = await params;
    const supplier = await getSupplier(org.businessId, id);
    if (!supplier) return jsonError("Supplier not found", 404);
    return jsonOk(supplier);
  } catch (e) {
    return handleApiError(e);
  }
}

/** PATCH /api/suppliers/[id] — update a supplier */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "client:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`supplier:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = UpdateSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const supplier = await updateSupplier(org.businessId, id, parsed.data);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "supplier.updated",
      metadata: { entity: "Supplier", entityId: id },
    });

    return jsonOk(supplier);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/suppliers/[id] — delete a supplier */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "client:delete");
    const { id } = await params;
    const _rl = rateLimitHeaders(`mut:delete:${org.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    await deleteSupplier(org.businessId, id);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "supplier.deleted",
      metadata: { entity: "Supplier", entityId: id },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
