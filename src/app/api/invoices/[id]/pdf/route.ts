import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { renderInvoicePdf } from "@/server/pdf";
import { handleApiError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";

// GET /api/invoices/[id]/pdf — stream a generated PDF for the owner's invoice
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const bucketKey = `invoice-pdf:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return NextResponse.json({ ok: false, error: "Too many requests. Please try again shortly." }, { status: 429 });
    }
    const pdf = await renderInvoicePdf(session.user.id, id);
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