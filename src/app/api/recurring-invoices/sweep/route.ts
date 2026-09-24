import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { sweepRecurringInvoices } from "@/server/recurring-invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

// BS-03: POST, not GET — state-changing work must not be triggerable by a
// plain link/img/navigation (CSRF via GET; SameSite=lax cookies ride along on
// top-level GET navigations).
export async function POST(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "invoice:update");
    const result = await sweepRecurringInvoices(orgCtx.businessId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
