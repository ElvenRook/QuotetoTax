import { NextRequest } from "next/server";
import { jsonOk, jsonError, handleApiError } from "@/server/api-utils";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getJobStops, getTodaysStops, buildRouteUrl, getMonthJobDates } from "@/server/routes";

/** GET /api/routes?date=yyyy-mm-dd — get route for a date, or today's route */
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "job:read");
    const { businessId } = orgCtx;
    const url = new URL(req.url);
    const dateParam = url.searchParams.get("date");
    const monthParam = url.searchParams.get("month"); // yyyy-mm format for calendar dots

    if (monthParam) {
      const [year, month] = monthParam.split("-").map(Number);
      if (!year || !month || month < 1 || month > 12) {
        return jsonError("Invalid month format. Use yyyy-mm.", 400);
      }
      const dates = await getMonthJobDates(businessId, year, month);
      return jsonOk({ dates });
    }

    let stops;
    if (dateParam) {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(dateParam)) {
        return jsonError("Invalid date format. Use yyyy-mm-dd.", 400);
      }
      stops = await getJobStops(businessId, dateParam);
    } else {
      stops = await getTodaysStops(businessId);
    }

    if (stops.length === 0) {
      return jsonOk({ stops: [], routeUrl: null, count: 0 });
    }

    return jsonOk({ stops, routeUrl: buildRouteUrl(stops), count: stops.length });
  } catch (e) {
    return handleApiError(e);
  }
}
