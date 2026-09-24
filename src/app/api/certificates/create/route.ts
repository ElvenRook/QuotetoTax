import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createCertificate, uploadCertificate, type CertificateType } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { certificateCreateSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/certificates/create — create certificate (JSON or FormData with optional file)
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      // FormData — create with optional file upload
      const form = await req.formData();
      const file = form.get("file") as File | null;

      const metadata = {
        clientId: (form.get("clientId") as string) || undefined,
        certificateType: (form.get("certificateType") as string) as CertificateType,
        customLabel: (form.get("customLabel") as string) || undefined,
        inspectionDate: (form.get("inspectionDate") as string) || new Date().toISOString().split("T")[0],
        validUntil: (form.get("validUntil") as string) || undefined,
        propertyAddressLine1: (form.get("propertyAddressLine1") as string) || undefined,
        propertyAddressLine2: (form.get("propertyAddressLine2") as string) || undefined,
        propertyCity: (form.get("propertyCity") as string) || undefined,
        propertyPostcode: (form.get("propertyPostcode") as string) || undefined,
      };

      if (!metadata.certificateType) {
        return jsonError("certificateType is required", 400);
      }
      if (!metadata.inspectionDate) {
        return jsonError("inspectionDate is required", 400);
      }

      let cert;
      if (file && typeof file !== "string") {
        // Upload mode — create certificate with file
        const buffer = Buffer.from(await file.arrayBuffer());
        cert = await uploadCertificate(businessId, session.user.id, {
          buffer,
          originalFileName: file.name,
          mimeType: file.type,
        }, metadata);
      } else {
        // No file — create draft certificate
        cert = await createCertificate(businessId, session.user.id, metadata);
      }

      await writeAudit({
        action: "certificate.create",
        userId: session.user.id,
        businessId,
        metadata: { certificateId: cert.id, type: cert.certificateType, hasFile: !!file },
        ip: getClientIp(req),
      });

      return jsonOk({ certificate: cert }, 201);
    } else {
      // JSON — create draft certificate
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
    }
  } catch (e) {
    return handleApiError(e);
  }
}
