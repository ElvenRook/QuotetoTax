import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { computeInvoiceInterest } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/invoices/[id]/interest — statutory interest as of today (overdue B2B only)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const interest = await computeInvoiceInterest(orgCtx.businessId, id);
    return jsonOk(interest);
  } catch (e) {
    return handleApiError(e);
  }
}