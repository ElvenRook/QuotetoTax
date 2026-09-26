import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { processReceiptOcr } from "@/server/receipts";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { guardCheck, guardNote, guardKeyForIp } from "@/server/security-guard";

// POST /api/receipts/[id]/process — trigger OCR processing
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;
    const ip = getClientIp(req) ?? "unknown";

    // §15 AI-02 — OCR is a billable vision call. A rejected burst is a
    // cost-abuse signal, so weigh it into the behavioural guard as well.
    const bucketKey = `receipt-ocr:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 });
    if (rl) {
      guardNote(guardKeyForIp(ip), "ai-spike");
      return rl;
    }

    const guard = guardCheck(guardKeyForIp(ip), { route: "/api/receipts/[id]/process" });
    if (!guard.allow) {
      await writeAudit({ action: "ai.guard_blocked", businessId, ip, metadata: { level: guard.level, route: "receipt-process" } });
      return NextResponse.json(
        { ok: false, error: guard.message },
        { status: guard.status, headers: guard.headers },
      );
    }

    const receipt = await processReceiptOcr(businessId, id, { userId: session.user.id });

    await writeAudit({
      action: "receipt.process",
      userId: session.user.id,
      businessId,
      metadata: { receiptId: receipt.id, ocrStatus: receipt.ocrStatus },
      ip,
    });

    return jsonOk({ receipt });
  } catch (e) {
    return handleApiError(e);
  }
}
