import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { markInvoiceAiReviewed } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// POST /api/invoices/[id]/review-ai — record the owner's review of
// AI-drafted content. While aiWarningsJson is non-null, send actions are blocked.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`review-ai:${session.user.id}`, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const invoice = await markInvoiceAiReviewed(session.user.id, id);

    const businessId = await requireBusinessId(session.user.id);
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
