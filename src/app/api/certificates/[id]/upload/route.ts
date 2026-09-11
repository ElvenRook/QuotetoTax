import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { attachFileToCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// POST /api/certificates/:id/upload — attach a file to an existing certificate
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:update");

    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return jsonError("No file provided", 400);
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    const cert = await attachFileToCertificate(businessId, id, {
      buffer,
      originalFileName: file.name,
      mimeType: file.type,
    });

    await writeAudit({
      action: "certificate.file_attached",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id, fileName: file.name, sizeBytes: buffer.length },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}
