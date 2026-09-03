import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { uploadReceipt, listReceipts } from "@/server/receipts";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/receipts — upload a receipt image
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();

    const bucketKey = `receipts:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const form = await req.formData();
    const file = form.get("receipt");
    if (!file || typeof file === "string") {
      return jsonError("No receipt file provided", 400);
    }

    const expenseId = (form.get("expenseId") as string) || undefined;
    const buffer = Buffer.from(await file.arrayBuffer());

    const receipt = await uploadReceipt(session.user.id, file.name, file.type, buffer, expenseId);

    const businessId = await tenantId(session.user.id);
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
    const session = await requireApiUser();
    const url = new URL(req.url);
    const ocrStatus = url.searchParams.get("ocrStatus") || undefined;
    const receipts = await listReceipts(session.user.id, ocrStatus ? { ocrStatus } : undefined);
    return jsonOk({ receipts });
  } catch (e) {
    return handleApiError(e);
  }
}
