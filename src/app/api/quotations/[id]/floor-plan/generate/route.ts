import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, type DetectedRoom } from "@/server/floor-plans";
import { generateTradeItemsFromRooms } from "@/server/ai/floor-plan";

/** POST /api/quotations/[id]/floor-plan/generate — generate line items from detected rooms */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    // Rate limit: 10 per minute
    const rl = rateLimitHeaders(`floor-plan-generate:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const floorPlan = await getFloorPlan(session.user.id, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);
    if (floorPlan.status !== "READY" || floorPlan.rooms.length === 0) {
      return jsonError("No rooms detected yet. Run detection first.", 400);
    }

    const body = await readJson(req);
    const rooms = (body.rooms as DetectedRoom[]) ?? floorPlan.rooms;
    const trades = Array.isArray(body.trades) ? body.trades as string[] : undefined;

    const result = await generateTradeItemsFromRooms(rooms, trades);

    await writeAudit({
      userId: session.user.id,
      action: "floor_plan.trade_items_generated",
      metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id, itemCount: result.lineItems.length },
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
