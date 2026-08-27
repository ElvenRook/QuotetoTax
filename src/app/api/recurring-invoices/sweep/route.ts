import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { sweepRecurringInvoices } from "@/server/recurring-invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

export async function GET(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const result = await sweepRecurringInvoices(session.user.id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
