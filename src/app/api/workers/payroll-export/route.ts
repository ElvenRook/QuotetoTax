import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listPayrollExportRows } from "@/server/workers";
import { csvEscape } from "@/lib/csv";
import { handleApiError, jsonError } from "@/server/api-utils";

// GET /api/workers/payroll-export?from=&to= — CSV of paid PAYE-casual gross
// pay, for importing into BrightPay/Sage/Xero Payroll ("run payroll elsewhere").
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const from = fromParam ? new Date(fromParam) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const to = toParam ? new Date(toParam) : new Date();
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return jsonError("Invalid date range", 400);
    }

    const rows = await listPayrollExportRows(businessId, from, to);
    const header = ["Worker", "Period start", "Period end", "Gross (GBP)", "Payment ID", "Method"];
    const lines = [header.map(csvEscape).join(",")];
    for (const r of rows) {
      lines.push(
        [
          csvEscape(r.workerName),
          csvEscape(r.periodStart),
          csvEscape(r.periodEnd),
          csvEscape((r.grossPence / 100).toFixed(2)),
          csvEscape(r.paymentId),
          csvEscape(r.method ?? ""),
        ].join(","),
      );
    }
    const filename = `payroll-export-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv`;
    return new Response(lines.join("\r\n") + "\r\n", {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
