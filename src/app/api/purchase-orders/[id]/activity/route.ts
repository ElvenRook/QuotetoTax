import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getPoActivity } from "@/server/purchase-orders";

/** GET /api/purchase-orders/[id]/activity — get activity log */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:read");
    const { id } = await params;
    const activities = await getPoActivity(org.businessId, id);
    return jsonOk(activities);
  } catch (e) {
    return handleApiError(e);
  }
}
