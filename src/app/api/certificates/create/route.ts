import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createCertificate, uploadCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, readJson, getClientIp, requireContentLength } from "@/server/api-utils";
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
      // IV-04: reject oversized declared bodies before formData() buffers them
      const reject = requireContentLength(req, 20 * 1024 * 1024 + 64 * 1024);
      if (reject) return reject;

      // FormData — create with optional file upload
      const form = await req.formData();
      const file = form.get("file") as File | null;

      const formStr = (key: string): string | undefined => {
        const v = form.get(key);
        return typeof v === "string" && v !== "" ? v : undefined;
      };

      // IV-04 fold-in: multipart metadata goes through the same Zod schema as
      // the JSON branch (was raw form.get() casts with no validation).
      const parsedMeta = certificateCreateSchema.safeParse({
        clientId: formStr("clientId"),
        certificateType: formStr("certificateType"),
        customLabel: formStr("customLabel"),
        inspectionDate: formStr("inspectionDate") ?? new Date().toISOString().split("T")[0],
        validUntil: formStr("validUntil"),
        propertyAddressLine1: formStr("propertyAddressLine1"),
        propertyAddressLine2: formStr("propertyAddressLine2"),
        propertyCity: formStr("propertyCity"),
        propertyPostcode: formStr("propertyPostcode"),
      });
      if (!parsedMeta.success) {
        return jsonError("Invalid input", 422, parsedMeta.error.flatten().fieldErrors);
      }

      const { clientId, quotationId, ...rest } = parsedMeta.data;
      const metadata = {
        ...rest,
        clientId: clientId ?? undefined,
        quotationId: quotationId ?? undefined,
      };

      let cert;
      if (file && typeof file !== "string") {
        // Upload mode — create certificate with file. No MIME passed: the DAO
        // content-sniffs the buffer itself (FU-01 — file.type is client-set).
        const buffer = Buffer.from(await file.arrayBuffer());
        cert = await uploadCertificate(businessId, session.user.id, {
          buffer,
          originalFileName: file.name,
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
