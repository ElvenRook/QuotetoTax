import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { transitionPoStatus, type PoStatus } from "@/server/purchase-orders";
import { z } from "zod";

const StatusSchema = z.object({
  status: z.enum(["APPROVED", "SENT", "RECEIVED", "BILLED", "CANCELLED"]),
  note: z.string().max(500).optional(),
});

/** PATCH /api/purchase-orders/[id]/status — transition PO status */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`po-status:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = StatusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const po = await transitionPoStatus(
      org.businessId,
      id,
      parsed.data.status as PoStatus,
      org.session.user.id,
      org.session.user.name ?? "User",
      parsed.data.note,
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.status_changed",
      metadata: { entity: "PurchaseOrder", entityId: id, newStatus: parsed.data.status },
    });

    return jsonOk(po);
  } catch (e) {
    return handleApiError(e);
  }
}
