import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { matchTransactionToInvoice } from "@/server/bank-import";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { z } from "zod";

const matchSchema = z.object({
  invoiceId: z.string().min(1),
});

// POST /api/bank-transactions/[id]/match — match to an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "bank:update");
    const { id } = await params;
    const body = await readJson(req);
    const { invoiceId } = matchSchema.parse(body);
    const result = await matchTransactionToInvoice(session.user.id, businessId, id, invoiceId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
