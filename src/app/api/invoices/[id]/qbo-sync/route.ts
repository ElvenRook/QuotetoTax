import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { pushInvoice, getQboSyncState, isQboPushEnabled } from "@/server/qbo-push";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// GET /api/invoices/[id]/qbo-sync — current QuickBooks push state for this invoice
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const [state, ready] = await Promise.all([
      getQboSyncState(orgCtx.businessId, "invoice", id),
      isQboPushEnabled(orgCtx.businessId),
    ]);
    return jsonOk({ state, ready });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/invoices/[id]/qbo-sync — manual "Push to QuickBooks" / retry.
// Never 5xx on a QBO-side failure: the outcome (SYNCED/ERROR) is returned so
// the badge can render it. Only genuine local failures (404 etc.) error.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `qbo-push:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 });
    if (rl) return rl;

    const [outcome, ready] = await Promise.all([
      pushInvoice(businessId, id),
      isQboPushEnabled(businessId),
    ]);

    await writeAudit({
      action: "qbo.push_invoice",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { status: outcome.state.status, pushed: outcome.pushed, remoteId: outcome.state.remoteId },
      ip: getClientIp(req),
    });

    return jsonOk({ state: outcome.state, pushed: outcome.pushed, ready });
  } catch (e) {
    return handleApiError(e);
  }
}
