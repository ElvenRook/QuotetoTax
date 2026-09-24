import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, type DetectedRoom } from "@/server/floor-plans";
import { generateTradeItemsFromRooms } from "@/server/ai/floor-plan";

const roomSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  areaM2: z.number(),
  perimeterM: z.number(),
  wallAreaM2: z.number(),
  ceilingHeightM: z.number(),
  widthM: z.number(),
  lengthM: z.number(),
  doorCount: z.number(),
  windowCount: z.number(),
  windowAreaM2: z.number(),
  confidence: z.number(),
  notes: z.string().optional(),
  isManual: z.boolean().optional(),
  floorTag: z.string().optional(),
});

const generateSchema = z.object({
  rooms: z.array(roomSchema).optional(),
  trades: z.array(z.string()).optional(),
});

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
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const rooms = (parsed.data.rooms as DetectedRoom[] | undefined) ?? floorPlan.rooms;
    const trades = parsed.data.trades;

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
