import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getFloorPlan, type DetectedRoom } from "@/server/floor-plans";
import { generateTradeItemsFromRooms } from "@/server/ai/floor-plan";

// §15 AI-07 — every room field is client-supplied and drives arithmetic in the
// offline generator: bound strings and require finite, bounded numbers so a
// NaN/Infinity/absurd value can't poison totals or bloat the prompt path.
const roomSchema = z.object({
  id: z.string().max(80),
  name: z.string().max(120),
  type: z.string().max(40),
  areaM2: z.number().finite().min(0).max(1_000_000),
  perimeterM: z.number().finite().min(0).max(1_000_000),
  wallAreaM2: z.number().finite().min(0).max(1_000_000),
  ceilingHeightM: z.number().finite().min(0).max(1_000),
  widthM: z.number().finite().min(0).max(1_000_000),
  lengthM: z.number().finite().min(0).max(1_000_000),
  doorCount: z.number().finite().int().min(0).max(10_000),
  windowCount: z.number().finite().int().min(0).max(10_000),
  windowAreaM2: z.number().finite().min(0).max(1_000_000),
  confidence: z.number().finite().min(0).max(1),
  notes: z.string().max(2_000).optional(),
  isManual: z.boolean().optional(),
  floorTag: z.string().max(40).optional(),
});

const generateSchema = z.object({
  rooms: z.array(roomSchema).max(200).optional(),
  trades: z.array(z.string().max(40)).max(20).optional(),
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
