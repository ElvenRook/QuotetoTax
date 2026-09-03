import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { markInvoiceAiReviewed, tenantId } from "@/server/invoices";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/review-ai — record the owner's review of
// AI-drafted content. While aiWarningsJson is non-null, send actions are blocked.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    if (!rateLimit(`review-ai:${session.user.id}`, { limit: 60, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const invoice = await markInvoiceAiReviewed(session.user.id, id);

    const businessId = await tenantId(session.user.id);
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
