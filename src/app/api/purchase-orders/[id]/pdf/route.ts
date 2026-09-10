import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError } from "@/server/api-utils";
import { renderPurchaseOrderPdf } from "@/server/pdf";

/** GET /api/purchase-orders/[id]/pdf — download PO PDF */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId } = await requireOrg();
    authorizeOrg({ businessId } as never, "purchase_orders:read");
    const { id } = await params;

    const pdfBuffer = await renderPurchaseOrderPdf(session.user.id, businessId, id);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="PO-${id}.pdf"`,
        "Content-Length": String(pdfBuffer.byteLength),
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
