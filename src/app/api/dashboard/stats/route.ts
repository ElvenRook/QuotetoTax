import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getDashboardStats } from "@/server/quotations";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/dashboard/stats
export async function GET(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const stats = await getDashboardStats(session.user.id);
    return jsonOk(stats);
  } catch (e) {
    return handleApiError(e);
  }
}