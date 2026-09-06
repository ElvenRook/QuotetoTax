import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { processReceiptOcr } from "@/server/receipts";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/receipts/[id]/process — trigger OCR processing
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `receipt-ocr:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const receipt = await processReceiptOcr(session.user.id, id);

    const businessId = await requireBusinessId(session.user.id);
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
