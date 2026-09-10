import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { markInvoiceAiReviewed } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/review-ai — record the owner's review of
// AI-drafted content. While aiWarningsJson is non-null, send actions are blocked.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`review-ai:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const invoice = await markInvoiceAiReviewed(businessId, id, session.user.id);

    await writeAudit({
      action: "invoice.ai.reviewed",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber },
    });

    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}
