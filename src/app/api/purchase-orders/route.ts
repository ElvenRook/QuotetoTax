import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { listPurchaseOrders, createPurchaseOrder, type PoStatus } from "@/server/purchase-orders";
import { z } from "zod";

const CreatePoSchema = z.object({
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

/** GET /api/purchase-orders — list all POs */
export async function GET(req: NextRequest) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:read");

    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const status = statusParam as PoStatus | null;

    const pos = await listPurchaseOrders(org.businessId, status ?? undefined);
    return jsonOk(pos);
  } catch (e) {
    return handleApiError(e);
  }
}

/** POST /api/purchase-orders — create a new PO */
export async function POST(req: NextRequest) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:create");

    const rl = rateLimitHeaders(`po:${org.memberId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = CreatePoSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const po = await createPurchaseOrder(
      org.businessId,
      org.session.user.id,
      org.session.user.name ?? "User",
      parsed.data,
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.created",
      metadata: { entity: "PurchaseOrder", entityId: po.id, poNumber: po.poNumber },
    });

    return jsonOk(po, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
