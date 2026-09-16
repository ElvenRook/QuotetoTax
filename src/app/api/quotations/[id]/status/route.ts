import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { setQuoteStatus, snapshotRevision } from "@/server/quotations";
import { quotationStatusSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/quotations/[id]/status — transition status, snapshot a revision
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:update");
    const { id } = await params;

    const bucketKey = `status:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = quotationStatusSchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);

    const quote = await setQuoteStatus(businessId, id, parsed.data.status, session.user.id);
    await snapshotRevision(businessId, id, session.user.id, quote);

    await writeAudit({
      action: `quotation.status.${quote.status.toLowerCase()}`,
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber, status: quote.status },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "quotations", id: quote.id });
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}