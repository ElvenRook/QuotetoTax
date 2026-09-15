import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCertificate } from "@/server/certificates";
import { readAttachmentFile } from "@/server/storage";
import { handleApiError, jsonError } from "@/server/api-utils";

// GET /api/certificates/[id]/download — download the certificate file
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");

    const { id } = await params;
    const cert = await getCertificate(businessId, id);

    if (!cert.pdfPath) {
      return jsonError("No file attached to this certificate", 404);
    }

    const fileBuffer = await readAttachmentFile(cert.pdfPath);
    const rawFilename = cert.originalFileName || `certificate-${cert.certificateNumber}.pdf`;
    // Sanitize filename: strip control characters and quotes to prevent header injection
    const safeFilename = rawFilename.replace(/[\r\n\x00-\x1f]/g, "_").replace(/"/g, "_");

    return new Response(new Uint8Array(fileBuffer), {
      headers: {
        "Content-Type": cert.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(rawFilename)}`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
