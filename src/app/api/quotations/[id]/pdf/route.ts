import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { renderQuotePdf } from "@/server/pdf";
import { handleApiError } from "@/server/api-utils";

// GET /api/quotations/[id]/pdf — stream a generated PDF for the owner's quote
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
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
