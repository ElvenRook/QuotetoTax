import { NextRequest, NextResponse } from "next/server";
import { getShareLink } from "@/server/shares";
import { renderQuotePdf, renderInvoicePdf } from "@/server/pdf";
import { db } from "@/server/db";
import { handleApiError, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/share/[token]/pdf — stream the shared document's PDF. Public like
// the share page: the token is the capability (unguessable, 30-day expiry).
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const rl = rateLimitHeaders(`share-pdf:${token}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;
    const link = await getShareLink(token);
    const business = await db.business.findFirst({
      where: { id: link.businessId },
      select: { ownerId: true, id: true },
    });
    if (!business) return jsonError("Document not found", 404);

    const pdf =
      link.documentType === "QUOTATION" && link.quotationId
        ? await renderQuotePdf(business.ownerId, business.id, link.quotationId)
        : link.invoiceId
          ? await renderInvoicePdf(business.ownerId, business.id, link.invoiceId)
          : null;
    if (!pdf) return jsonError("Document not found", 404);

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="document.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}