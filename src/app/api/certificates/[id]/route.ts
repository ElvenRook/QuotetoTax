import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCertificate, updateCertificate, deleteCertificate } from "@/server/certificates";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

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

    const body = await req.json();

    const cert = await updateCertificate(businessId, id, {
      clientId: body.clientId,
      quotationId: body.quotationId,
      customLabel: body.customLabel,
      status: body.status,
      inspectionDate: body.inspectionDate,
      validUntil: body.validUntil,
      propertyAddressLine1: body.propertyAddressLine1,
      propertyAddressLine2: body.propertyAddressLine2,
      propertyCity: body.propertyCity,
      propertyPostcode: body.propertyPostcode,
      dataJson: body.dataJson,
    });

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
