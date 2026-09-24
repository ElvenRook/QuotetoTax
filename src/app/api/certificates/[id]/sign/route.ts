import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { signCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { certificateSignSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/certificates/:id/sign — engineer sign-off
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = certificateSignSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const cert = await signCertificate(businessId, id, parsed.data);

    await writeAudit({
      action: "certificate.sign",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id, engineerName: parsed.data.name },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}
