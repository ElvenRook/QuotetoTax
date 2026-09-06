import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getReceipt, deleteReceipt } from "@/server/receipts";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/receipts/[id] — get receipt details
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const receipt = await getReceipt(session.user.id, id);
    return jsonOk({ receipt });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/receipts/[id] — delete receipt
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    await deleteReceipt(session.user.id, id);

    const businessId = await requireBusinessId(session.user.id);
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
