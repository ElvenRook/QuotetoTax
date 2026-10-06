import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { matchTransactionToExpense, matchTransactionToInvoice } from "@/server/bank-import";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const matchSchema = z
  .object({
    invoiceId: z.string().min(1).optional(),
    expenseId: z.string().min(1).optional(),
    writeOffRemainder: z.boolean().optional(),
  })
  .refine((b) => Boolean(b.invoiceId) !== Boolean(b.expenseId), {
    message: "Provide exactly one of invoiceId or expenseId",
  });

// POST /api/bank-transactions/[id]/match — match to an invoice (credit) or expense (debit)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const { invoiceId, expenseId, writeOffRemainder } = matchSchema.parse(body);
    const result = invoiceId
      ? await matchTransactionToInvoice(session.user.id, businessId, id, invoiceId, { writeOffRemainder })
      : await matchTransactionToExpense(session.user.id, businessId, id, expenseId as string);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
