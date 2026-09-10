import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { matchReceiptToExpense } from "@/server/receipts";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const matchSchema = z.object({
  expenseId: z.string().min(1),
});

// POST /api/receipts/[id]/match — match receipt to an expense
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `receipt-match:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = matchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const receipt = await matchReceiptToExpense(businessId, id, parsed.data.expenseId);

    await writeAudit({
      action: "receipt.match",
      userId: session.user.id,
      businessId,
      metadata: { receiptId: receipt.id, expenseId: receipt.expenseId },
      ip: getClientIp(req),
    });

    return jsonOk({ receipt });
  } catch (e) {
    return handleApiError(e);
  }
}
