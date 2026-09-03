import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { listRevisionSnapshots, snapshotRevision, getQuoteForOwner } from "@/server/quotations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/quotations/[id]/revisions
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const revisions = await listRevisionSnapshots(session.user.id, id);
    return jsonOk({ revisions });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/quotations/[id]/revisions — snapshot the current state (finalise)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const quote = await getQuoteForOwner(session.user.id, id);
    await snapshotRevision(session.user.id, id, session.user.id, quote);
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