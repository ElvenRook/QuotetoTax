import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createCertificate, listCertificates, type CertificateType } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { certificateCreateSchema } from "@/lib/validators";
import { intParam } from "@/lib/query";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/certificates — list certificates
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");

    const url = new URL(req.url);
    const q = url.searchParams.get("q") || undefined;
    const type = (url.searchParams.get("type") as CertificateType | null) ?? undefined;
    const status = url.searchParams.get("status") as "DRAFT" | "COMPLETED" | "ARCHIVED" | null ?? undefined;
    const clientId = url.searchParams.get("clientId") || undefined;
    const rawExpiring = url.searchParams.get("expiringWithinDays");
    let expiringWithinDays: number | undefined;
    if (rawExpiring !== null) {
      const n = intParam(rawExpiring, -1, { min: 0, max: 3650 });
      if (n < 0) return jsonError("Invalid expiringWithinDays", 400);
      expiringWithinDays = n;
    }
    const take = intParam(url.searchParams.get("take"), 50, { min: 1, max: 100 });
    const skip = intParam(url.searchParams.get("skip"), 0, { min: 0 });

    const result = await listCertificates(businessId, {
      q,
      type,
      status,
      clientId,
      expiringWithinDays,
      take,
      skip,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/certificates — create a new certificate
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = certificateCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const { clientId, quotationId, ...rest } = parsed.data;
    const cert = await createCertificate(businessId, session.user.id, {
      ...rest,
      clientId: clientId ?? undefined,
      quotationId: quotationId ?? undefined,
    });

    await writeAudit({
      action: "certificate.create",
      userId: session.user.id,
      businessId,
      metadata: { certificateId: cert.id, type: cert.certificateType },
      ip: getClientIp(req),
    });

    return jsonOk({ certificate: cert }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
