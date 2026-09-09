import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { markQuoteAiReviewed } from "@/server/quotations";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/quotations/[id]/review-ai — record the owner's review of
// AI-drafted content. While aiWarningsJson is non-null, send actions are blocked.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, role, businessId } = await requireOrg();
    authorize(role, "quotation:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`review-ai:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const quote = await markQuoteAiReviewed(businessId, id, session.user.id);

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
