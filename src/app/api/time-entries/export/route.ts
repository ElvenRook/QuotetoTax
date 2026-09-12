import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { exportTimeEntriesCsv } from "@/server/time-tracking";
import { handleApiError } from "@/server/api-utils";

// GET /api/time-entries/export?userId=...&from=...&to=...
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:read");

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? undefined;
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;

    const csv = await exportTimeEntriesCsv(orgCtx.businessId, { userId, from, to });

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="time-entries-${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
