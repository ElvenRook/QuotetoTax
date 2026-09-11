import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { renderCertificatePdf } from "@/server/pdf";
import { handleApiError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/certificates/:id/pdf — generate and download certificate PDF
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");

    const pdfBuffer = await renderCertificatePdf(businessId, id);

    await writeAudit({
      action: "certificate.pdf_generate",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: id },
      ip: getClientIp(req),
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="certificate-${id}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
