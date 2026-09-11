import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { signCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// POST /api/certificates/:id/sign — engineer sign-off
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:update");

    const body = await req.json();

    if (!body.name?.trim()) {
      return jsonError("Engineer name is required", 400);
    }
    if (!body.signatureDataUrl) {
      return jsonError("Signature is required", 400);
    }

    const cert = await signCertificate(businessId, id, {
      name: body.name,
      signatureDataUrl: body.signatureDataUrl,
      regNumber: body.regNumber,
      idCardNumber: body.idCardNumber,
    });

    await writeAudit({
      action: "certificate.sign",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id, engineerName: body.name },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}
