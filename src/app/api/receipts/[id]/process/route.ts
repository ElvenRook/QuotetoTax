import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { processReceiptOcr } from "@/server/receipts";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/receipts/[id]/process — trigger OCR processing
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `receipt-ocr:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const receipt = await processReceiptOcr(businessId, id);

    await writeAudit({
      action: "receipt.process",
      userId: session.user.id,
      businessId,
      metadata: { receiptId: receipt.id, ocrStatus: receipt.ocrStatus },
      ip: getClientIp(req),
    });

    return jsonOk({ receipt });
  } catch (e) {
    return handleApiError(e);
  }
}
