import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { handleApiError } from "@/server/api-utils";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { readAttachmentFile } from "@/server/storage";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";

/** GET /api/quotations/[id]/attachments/[attachmentId] — serve an attachment file */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  try {
    const session = await requireApiUser();
    const { id, attachmentId } = await params;

    const business = await getBusinessByOwnerIdOrDefault(session.user.id);
    if (!business) throw new ApiError("No business found", 404);
    const businessId = business.id;

    const quote = await db.quotation.findFirst({ where: { id, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    const attachment = await db.attachment.findFirst({
      where: { id: attachmentId, quotationId: id, businessId, kind: "QUOTATION_PHOTO" },
    });
    if (!attachment) throw new ApiError("Attachment not found", 404);
    if (!attachment.storagePath) throw new ApiError("Attachment has no stored file", 500);

    const buffer = await readAttachmentFile(attachment.storagePath);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": attachment.contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename="${encodeURIComponent(attachment.filename)}"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
