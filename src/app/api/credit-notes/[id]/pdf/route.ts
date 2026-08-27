import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { renderCreditNotePdf } from "@/server/pdf";
import { handleApiError, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";

// GET /api/credit-notes/[id]/pdf — stream a generated PDF for the owner's credit note
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const bucketKey = `credit-note-pdf:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }
    const pdf = await renderCreditNotePdf(session.user.id, id);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="credit-note.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
