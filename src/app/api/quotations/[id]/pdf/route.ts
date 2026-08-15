import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { renderQuotePdf } from "@/server/pdf";
import { handleApiError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";

// GET /api/quotations/[id]/pdf — stream a generated PDF for the owner's quote
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const bucketKey = `quotation-pdf:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return NextResponse.json({ ok: false, error: "Too many requests. Please try again shortly." }, { status: 429 });
    }
    const pdf = await renderQuotePdf(session.user.id, id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="quotation.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
