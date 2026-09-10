import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError } from "@/server/api-utils";
import { getFloorPlan, exportRoomsToCsv } from "@/server/floor-plans";

/** GET /api/quotations/[id]/floor-plan/export — export rooms as CSV */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:read");
    const { id } = await params;

    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan || floorPlan.rooms.length === 0) {
      return new Response("No rooms to export", { status: 404 });
    }

    const csv = exportRoomsToCsv(floorPlan.rooms);

    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="floor-plan-${id}-rooms.csv"`,
        "Cache-Control": "private, no-cache",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
