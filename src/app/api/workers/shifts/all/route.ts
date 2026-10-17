import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listWorkerShifts } from "@/server/workers";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

// GET /api/workers/shifts/all?from=&to=&unpaidOnly=1 — cross-worker shift
// list for the payment-run builder.
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const url = new URL(req.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;
    if ((from && Number.isNaN(fromDate!.getTime())) || (to && Number.isNaN(toDate!.getTime()))) {
      return jsonError("Invalid date", 400);
    }
    const shifts = await listWorkerShifts(businessId, {
      from: fromDate,
      to: toDate,
      unpaidOnly: url.searchParams.get("unpaidOnly") === "1",
    });
    return jsonOk({ shifts });
  } catch (e) {
    return handleApiError(e);
  }
}
