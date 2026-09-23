import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, type DetectedRoom } from "@/server/floor-plans";
import { generateTradeItemsFromRooms } from "@/server/ai/floor-plan";

/** POST /api/quotations/[id]/floor-plan/generate — generate line items from detected rooms */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:read");
    const { id } = await params;

    // Rate limit: 10 per minute
    const rl = rateLimitHeaders(`floor-plan-generate:${org.memberId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);
    if (floorPlan.status !== "READY" || floorPlan.rooms.length === 0) {
      return jsonError("No rooms detected yet. Run detection first.", 400);
    }

    const body = await readJson(req);
    const rooms = (body.rooms as DetectedRoom[]) ?? floorPlan.rooms;
    const trades = Array.isArray(body.trades) ? body.trades as string[] : undefined;

    const result = await generateTradeItemsFromRooms(rooms, trades);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.trade_items_generated",
      metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id, itemCount: result.lineItems.length },
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
