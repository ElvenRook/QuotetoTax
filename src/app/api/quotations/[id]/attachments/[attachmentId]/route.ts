import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError } from "@/server/api-utils";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { readAttachmentFile } from "@/server/storage";
import { contentDisposition } from "@/lib/files";

/** GET /api/quotations/[id]/attachments/[attachmentId] — serve an attachment file */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  try {
    // FU-06: same tenant resolution + permission gate as list/upload/delete —
    // the old getBusinessByOwnerIdOrDefault heuristic skipped authorizeOrg and
    // could resolve a different business than the active org context.
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");
    const { id, attachmentId } = await params;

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
        "Content-Disposition": contentDisposition("inline", attachment.filename),
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
