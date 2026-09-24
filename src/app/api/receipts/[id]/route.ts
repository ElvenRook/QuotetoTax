import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getReceipt, deleteReceipt } from "@/server/receipts";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/receipts/[id] — get receipt details
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "receipt:read");
    const { id } = await params;
    const receipt = await getReceipt(session.user.id, businessId, id);
    return jsonOk({ receipt });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/receipts/[id] — delete receipt
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "receipt:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    await deleteReceipt(session.user.id, businessId, id);

    await writeAudit({
      action: "receipt.delete",
      userId: session.user.id,
      businessId,
      metadata: { receiptId: id },
      ip: getClientIp(req),
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
