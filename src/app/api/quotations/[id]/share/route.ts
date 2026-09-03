import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { createShareLink } from "@/server/shares";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/share — create a 30-day share link for the quote
// (used by the WhatsApp / copy-to-clipboard channel in the send panel).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    if (!rateLimit(`share:${session.user.id}`, { limit: 20, windowMs: 60_000 })) {
      return jsonError("Too many share links. Please wait a moment and try again.", 429);
    }

    const share = await createShareLink(session.user.id, { quotationId: id });
    const businessId = await tenantId(session.user.id);

    await writeAudit({
      action: "quotation.share.created",
      userId: session.user.id,
      businessId,
      metadata: { quotationId: id, expiresAt: share.expiresAt.toISOString() },
      ip: getClientIp(req),
    });

    return jsonOk({ share });
  } catch (e) {
    return handleApiError(e);
  }
}