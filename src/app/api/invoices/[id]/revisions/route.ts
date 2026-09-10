import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listInvoiceRevisions } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/invoices/[id]/revisions — prior amounts kept on record when a sent
// invoice is revised. The latest revision is always the current state.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const revisions = await listInvoiceRevisions(session.user.id, id);
    return jsonOk({ revisions });
  } catch (e) {
    return handleApiError(e);
  }
}