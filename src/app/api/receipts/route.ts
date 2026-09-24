import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { uploadReceipt, listReceipts } from "@/server/receipts";
import { handleApiError, jsonOk, jsonError, getClientIp, requireContentLength } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/receipts — upload a receipt image
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "receipt:create");

    const bucketKey = `receipts:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    // Pre-check before formData() buffers the body: 10 MB file + 64 KB overhead
    const reject = requireContentLength(req, 10 * 1024 * 1024 + 64 * 1024);
    if (reject) return reject;

    const form = await req.formData();
    const file = form.get("receipt");
    if (!file || typeof file === "string") {
      return jsonError("No receipt file provided", 400);
    }

    // Check file size before buffering into memory (10 MB limit)
    const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_RECEIPT_BYTES) {
      return jsonError("File too large — maximum 10 MB.", 413);
    }

    const expenseId = (form.get("expenseId") as string) || undefined;
    const buffer = Buffer.from(await file.arrayBuffer());

    const receipt = await uploadReceipt(session.user.id, businessId, file.name, file.type, buffer, expenseId);

    await writeAudit({
      action: "receipt.upload",
      userId: session.user.id,
      businessId,
      metadata: { receiptId: receipt.id, filename: receipt.originalFilename, sizeBytes: receipt.sizeBytes },
      ip: getClientIp(req),
    });

    return jsonOk({ receipt }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/receipts — list receipts
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "receipt:read");
    const url = new URL(req.url);
    const ocrStatus = url.searchParams.get("ocrStatus") || undefined;
    const receipts = await listReceipts(session.user.id, businessId, ocrStatus ? { ocrStatus } : undefined);
    return jsonOk({ receipts });
  } catch (e) {
    return handleApiError(e);
  }
}
