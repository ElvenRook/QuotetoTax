import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCertificate, updateCertificate, deleteCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, readJson, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { certificateUpdateSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/certificates/:id — get certificate detail
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");

    const cert = await getCertificate(businessId, id);
    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/certificates/:id — update certificate
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = certificateUpdateSchema.safeParse(body);
    if (!parsed.success) {
      const { jsonError: je } = await import("@/server/api-utils");
      return je("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const cert = await updateCertificate(businessId, id, parsed.data);

    await writeAudit({
      action: "certificate.update",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/certificates/:id — delete certificate (draft only)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    await deleteCertificate(businessId, id);

    await writeAudit({
      action: "certificate.delete",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: id },
      ip: getClientIp(req),
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
