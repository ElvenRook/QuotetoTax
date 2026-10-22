import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { pushClient, getQboSyncState, isQboPushEnabled } from "@/server/qbo-push";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// GET /api/clients/[id]/qbo-sync — current QuickBooks push state for this client
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "client:read");
    const { id } = await params;
    const [state, ready] = await Promise.all([
      getQboSyncState(orgCtx.businessId, "client", id),
      isQboPushEnabled(orgCtx.businessId),
    ]);
    return jsonOk({ state, ready });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/clients/[id]/qbo-sync — manual "Push to QuickBooks" / retry.
// Sync failures come back as state.status = "ERROR", never as a 5xx.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:update");
    const { id } = await params;

    const bucketKey = `qbo-push:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 });
    if (rl) return rl;

    const [outcome, ready] = await Promise.all([
      pushClient(businessId, id),
      isQboPushEnabled(businessId),
    ]);

    await writeAudit({
      action: "qbo.push_client",
      userId: session.user.id,
      businessId,
      metadata: { clientId: id, status: outcome.state.status, pushed: outcome.pushed, remoteId: outcome.state.remoteId },
      ip: getClientIp(req),
    });

    return jsonOk({ state: outcome.state, pushed: outcome.pushed, ready });
  } catch (e) {
    return handleApiError(e);
  }
}
