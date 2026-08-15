import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { computeInvoiceInterest } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/invoices/[id]/interest — statutory interest as of today (overdue B2B only)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const interest = await computeInvoiceInterest(session.user.id, id);
    return jsonOk(interest);
  } catch (e) {
    return handleApiError(e);
  }
}