import { NextRequest, NextResponse } from "next/server";
import { requirePortalSession } from "@/server/portal-auth";
import { renderQuotePdf } from "@/server/pdf";
import { readAttachmentFile } from "@/server/storage";
import { db } from "@/server/db";
import { handleApiError, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

function safeFilename(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-") || "quotation";
}

/**
 * GET /api/portal/quotes/[id]/pdf
 * Authenticated client downloads their quotation PDF — the signed copy after
 * acceptance (stored at Quotation.signedPdfPath), otherwise a fresh render.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const rl = rateLimitHeaders(`portal-pdf:${ctx.clientId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;
    const quote = await db.quotation.findFirst({
      where: { id, businessId: ctx.businessId, clientId: ctx.clientId },
      select: { id: true, quoteNumber: true, signedPdfPath: true },
    });
    if (!quote) return jsonError("Quotation not found", 404);

    const business = await db.business.findFirst({
      where: { id: ctx.businessId },
      select: { ownerId: true, id: true },
    });
    if (!business) return jsonError("Quotation not found", 404);

    let pdf: Buffer;
    let filename = `${safeFilename(quote.quoteNumber)}.pdf`;
    if (quote.signedPdfPath) {
      try {
        pdf = await readAttachmentFile(quote.signedPdfPath);
        filename = `${safeFilename(quote.quoteNumber)}_signed.pdf`;
      } catch {
        pdf = await renderQuotePdf(business.ownerId, business.id, quote.id);
      }
    } else {
      pdf = await renderQuotePdf(business.ownerId, business.id, quote.id);
    }

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "GET" });
  }
}
