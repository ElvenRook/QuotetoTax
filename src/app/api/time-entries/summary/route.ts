import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getTimeEntrySummary } from "@/server/time-tracking";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

// GET /api/time-entries/summary?userId=...&from=...&to=...&groupBy=day|week
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:read");

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? undefined;
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const groupBy = (url.searchParams.get("groupBy") ?? "day") as "day" | "week";

    if (!from || !to) {
      return jsonError("from and to query parameters are required", 400);
    }

    const summary = await getTimeEntrySummary(orgCtx.businessId, {
      userId,
      from,
      to,
      groupBy,
    });
    return jsonOk({ summary });
  } catch (e) {
    return handleApiError(e);
  }
}
