import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { requoteQuote, snapshotRevision } from "@/server/quotations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/requote — create a new DRAFT from a rejected quote
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const quote = await requoteQuote(session.user.id, id);
    await snapshotRevision(quote.businessId, quote.id, session.user.id, quote);
    await writeAudit({
      action: "quotation.requote",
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
