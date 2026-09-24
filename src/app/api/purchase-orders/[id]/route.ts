import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getPurchaseOrder, updatePurchaseOrder, deletePurchaseOrder } from "@/server/purchase-orders";
import { z } from "zod";

const UpdatePoSchema = z.object({
  supplierId: z.string().optional().nullable(),
  jobId: z.string().optional().nullable(),
  quotationId: z.string().optional().nullable(),
  deliveryAddress: z.string().max(500).optional().nullable(),
  requiredDate: z.string().optional().nullable(),
  expectedDate: z.string().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  lineItems: z.array(z.object({
    description: z.string().min(1).max(500),
    quantity: z.number().min(0).max(1000000).optional(),
    unit: z.string().max(32).optional(),
    unitCostPence: z.number().int().min(0),
    taxRateBp: z.number().int().min(0).max(100000).optional(),
    category: z.string().max(50).optional().nullable(),
    notes: z.string().max(500).optional().nullable(),
  })).optional(),
});

/** GET /api/purchase-orders/[id] — get a PO */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:read");
    const { id } = await params;
    const po = await getPurchaseOrder(org.businessId, id);
    if (!po) return jsonError("Purchase order not found", 404);
    return jsonOk(po);
  } catch (e) {
    return handleApiError(e);
  }
}

/** PATCH /api/purchase-orders/[id] — update a PO */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`po:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = UpdatePoSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const po = await updatePurchaseOrder(
      org.businessId,
      id,
      org.session.user.id,
      org.session.user.name ?? "User",
      parsed.data,
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.updated",
      metadata: { entity: "PurchaseOrder", entityId: id },
    });

    return jsonOk(po);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/purchase-orders/[id] — delete a PO */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:delete");
    const { id } = await params;

    const rl = rateLimitHeaders(`mut:delete:${org.memberId}`, { limit: 60, windowMs: 60_000 });
    if (rl) return rl;

    await deletePurchaseOrder(
      org.businessId,
      id,
      org.session.user.id,
      org.session.user.name ?? "User",
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.deleted",
      metadata: { entity: "PurchaseOrder", entityId: id },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
