import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createShareLink } from "@/server/shares";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/share — create a 30-day share link for the invoice
// (used by the WhatsApp / copy-to-clipboard channel in the send panel).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:create");
    const { id } = await params;

    const rl = rateLimitHeaders(`share:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const share = await createShareLink(session.user.id, { invoiceId: id });

    await writeAudit({
      action: "invoice.share.created",
      userId: session.user.id,
      businessId,
      metadata: { invoiceId: id, expiresAt: share.expiresAt.toISOString() },
      ip: getClientIp(req),
    });

    return jsonOk({ share });
  } catch (e) {
    return handleApiError(e);
  }
}