import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { matchTransactionToInvoice } from "@/server/bank-import";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const matchSchema = z.object({
  invoiceId: z.string().min(1),
});

// POST /api/bank-transactions/[id]/match — match to an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const { invoiceId } = matchSchema.parse(body);
    const result = await matchTransactionToInvoice(session.user.id, businessId, id, invoiceId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
