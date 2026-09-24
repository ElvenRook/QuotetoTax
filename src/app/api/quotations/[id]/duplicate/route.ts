import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { duplicateQuote, snapshotRevision } from "@/server/quotations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/duplicate — new number, new draft, content kept
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const _rl = rateLimitHeaders(`mut:post:${session.user.id}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const quote = await duplicateQuote(session.user.id, id);
    await snapshotRevision(quote.businessId, quote.id, session.user.id, quote);
    await writeAudit({
      action: "quotation.duplicate",
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { from: id, to: quote.id, quoteNumber: quote.quoteNumber },
      ip: getClientIp(_req),
    });
    return jsonOk({ quote }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}