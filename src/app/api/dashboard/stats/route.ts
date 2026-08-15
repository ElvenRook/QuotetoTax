import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getDashboardStats } from "@/server/quotations";
import { getInvoiceDashboardStats } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/dashboard/stats
export async function GET(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const [stats, receivables] = await Promise.all([
      getDashboardStats(session.user.id),
      getInvoiceDashboardStats(session.user.id),
    ]);
    return jsonOk({ ...stats, receivables });
  } catch (e) {
    return handleApiError(e);
  }
}