import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { sweepRecurringInvoices } from "@/server/recurring-invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const result = await sweepRecurringInvoices(orgCtx.businessId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
