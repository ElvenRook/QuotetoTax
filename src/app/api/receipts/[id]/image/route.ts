import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError } from "@/server/api-utils";
import { getReceipt } from "@/server/receipts";
import { readAttachmentFile } from "@/server/storage";
import { contentDisposition } from "@/lib/files";

/** GET /api/receipts/[id]/image — serve the receipt image file */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "receipt:read");
    const { session, businessId } = orgCtx;
    const { id } = await params;

    const receipt = await getReceipt(session.user.id, businessId, id);
    if (!receipt) return new NextResponse("Not found", { status: 404 });

    const buffer = await readAttachmentFile(receipt.imagePath);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": receipt.mimeType,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": contentDisposition("inline", receipt.originalFilename),
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
