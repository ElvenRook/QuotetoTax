import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { setQuoteStatus, snapshotRevision } from "@/server/quotations";
import { quotationStatusSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/status — transition status, snapshot a revision
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `status:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = quotationStatusSchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);

    const quote = await setQuoteStatus(session.user.id, id, parsed.data.status);
    await snapshotRevision(session.user.id, id, session.user.id, quote);

    await writeAudit({
      action: `quotation.status.${quote.status.toLowerCase()}`,
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber, status: quote.status },
      ip: getClientIp(req),
    });
    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}