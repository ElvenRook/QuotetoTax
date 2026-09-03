import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { matchReceiptToExpense } from "@/server/receipts";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const matchSchema = z.object({
  expenseId: z.string().min(1),
});

// POST /api/receipts/[id]/match — match receipt to an expense
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `receipt-match:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = matchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const receipt = await matchReceiptToExpense(session.user.id, id, parsed.data.expenseId);

    const businessId = await tenantId(session.user.id);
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
