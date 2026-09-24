import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listRevisionSnapshots, snapshotRevision, getQuoteForOwner } from "@/server/quotations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/quotations/[id]/revisions
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");
    const { id } = await params;
    const revisions = await listRevisionSnapshots(session.user.id, businessId, id);
    return jsonOk({ revisions });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/quotations/[id]/revisions — snapshot the current state (finalise)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const quote = await getQuoteForOwner(session.user.id, businessId, id);
    await snapshotRevision(businessId, id, session.user.id, quote);
    await writeAudit({
      action: "quotation.revision",
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { quotationId: id, revision: quote.revision + 1 },
      ip: getClientIp(req),
    });
    return jsonOk({ revision: quote.revision + 1 });
  } catch (e) {
    return handleApiError(e);
  }
}