import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { uploadReceipt } from "@/server/tax-quarters";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB (slightly larger than the 10 MB file limit)

// POST /api/tax-quarters/[id]/expenses/[expenseId]/receipt — upload receipt
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "expense:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { expenseId } = await params;

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return jsonError("Expected multipart/form-data", 400);
    }

    const contentLength = Number(req.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonError("Request body too large", 413);
    }

    const formData = await req.formData();
    const file = formData.get("receipt");

    if (!file || !(file instanceof File)) {
      return jsonError("No receipt file provided", 400);
    }

    if (file.size > MAX_BODY_BYTES) {
      return jsonError("File too large (max 10 MB)", 413);
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    await uploadReceipt(orgCtx.businessId, expenseId, file.name, file.type, buffer);

    await writeAudit({
      action: "expense.receipt-upload",
      businessId: orgCtx.businessId,
      userId: orgCtx.session.user.id,
      ip: getClientIp(req),
      metadata: { expenseId },
    });

    return jsonOk({ uploaded: true });
  } catch (e) {
    return handleApiError(e);
  }
}
