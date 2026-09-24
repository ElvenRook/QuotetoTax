import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listTimeEntries, startTimeEntry, getRunningTimer } from "@/server/time-tracking";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { timeEntryCreateSchema } from "@/lib/validators";
import { broadcast } from "@/server/broadcast";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/time-entries?userId=...&from=...&to=...&calendarEventId=...&jobId=...
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:read");

    const url = new URL(req.url);
    const userId = url.searchParams.get("userId") ?? undefined;
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;
    const calendarEventId = url.searchParams.get("calendarEventId") ?? undefined;
    const jobId = url.searchParams.get("jobId") ?? undefined;
    const runningOnly = url.searchParams.get("running") === "true";

    if (runningOnly) {
      const running = await getRunningTimer(orgCtx.businessId, orgCtx.session.user.id);
      return jsonOk({ running });
    }

    const entries = await listTimeEntries(orgCtx.businessId, {
      userId,
      from,
      to,
      calendarEventId,
      jobId,
    });
    return jsonOk({ entries });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/time-entries — start a timer or create a manual entry
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = timeEntryCreateSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const entry = await startTimeEntry(orgCtx.businessId, orgCtx.session.user.id, parsed.data);
    broadcast(orgCtx.businessId, { type: "data-changed", domain: "time-entries", id: entry.id });
    return jsonOk(entry, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
