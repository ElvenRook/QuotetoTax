import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { markQuoteAiReviewed } from "@/server/quotations";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/review-ai — record the owner's review of
// AI-drafted content. While aiWarningsJson is non-null, send actions are blocked.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`review-ai:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const quote = await markQuoteAiReviewed(session.user.id, id);

    await writeAudit({
      action: "quotation.ai.reviewed",
      userId: session.user.id,
      businessId: quote.businessId,
      metadata: { quotationId: quote.id, quoteNumber: quote.quoteNumber },
    });

    return jsonOk({ quote });
  } catch (e) {
    return handleApiError(e);
  }
}
