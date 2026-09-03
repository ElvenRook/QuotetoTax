import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { processReceiptOcr } from "@/server/receipts";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/receipts/[id]/process — trigger OCR processing
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `receipt-ocr:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const receipt = await processReceiptOcr(session.user.id, id);

    const businessId = await tenantId(session.user.id);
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
