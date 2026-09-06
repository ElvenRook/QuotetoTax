import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { requireBusinessId } from "@/server/business-id";
import { createShareLink } from "@/server/shares";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/credit-notes/[id]/share — create a 30-day share link for the credit note
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`share:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const share = await createShareLink(session.user.id, { creditNoteId: id });

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "credit-note.share.created",
      userId: session.user.id,
      businessId,
      metadata: { creditNoteId: id, expiresAt: share.expiresAt.toISOString() },
      ip: getClientIp(req),
    });

    return jsonOk({ share });
  } catch (e) {
    return handleApiError(e);
  }
}
