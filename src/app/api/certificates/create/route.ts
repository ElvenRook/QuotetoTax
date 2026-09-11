import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createCertificate, uploadCertificate, type CertificateType } from "@/server/certificates";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// POST /api/certificates/create — create certificate (JSON or FormData with optional file)
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:create");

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
      const body = await req.json();

      if (!body.certificateType) {
        return jsonError("certificateType is required", 400);
      }
      if (!body.inspectionDate) {
        return jsonError("inspectionDate is required", 400);
      }

      const cert = await createCertificate(businessId, session.user.id, {
        clientId: body.clientId,
        quotationId: body.quotationId,
        certificateType: body.certificateType,
        customLabel: body.customLabel,
        inspectionDate: body.inspectionDate,
        validUntil: body.validUntil,
        propertyAddressLine1: body.propertyAddressLine1,
        propertyAddressLine2: body.propertyAddressLine2,
        propertyCity: body.propertyCity,
        propertyPostcode: body.propertyPostcode,
        dataJson: body.dataJson,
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
