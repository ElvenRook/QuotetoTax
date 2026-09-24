import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { renderInvoicePdf } from "@/server/pdf";
import { handleApiError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/invoices/[id]/pdf — stream a generated PDF for the owner's invoice
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoice:read");
    const { session, businessId } = orgCtx;
    const { id } = await params;
    const bucketKey = `invoice-pdf:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;
    const pdf = await renderInvoicePdf(session.user.id, businessId, id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="invoice.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}