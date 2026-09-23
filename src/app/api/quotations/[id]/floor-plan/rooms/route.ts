import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { updateRooms, createBlankRoom, type DetectedRoom, type RoomType } from "@/server/floor-plans";

/** PATCH /api/quotations/[id]/floor-plan/rooms — update rooms after user edits */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-rooms:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    if (!Array.isArray(body.rooms)) {
      return jsonError("rooms must be an array", 400);
    }

    const rooms = body.rooms as DetectedRoom[];
    const floorPlan = await updateRooms(org.businessId, id, rooms);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.rooms_updated",
      metadata: { entity: "FloorPlan", entityId: id, roomCount: rooms.length },
    });

    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}

/** POST /api/quotations/[id]/floor-plan/rooms — add a manually created room */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-rooms:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const { getFloorPlan } = await import("@/server/floor-plans");
    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);

    // Create a new blank room based on current rooms
    const newRoom = createBlankRoom(floorPlan.rooms);

    // Merge with any user-provided overrides
    const room: DetectedRoom = {
      ...newRoom,
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(typeof body.type === "string" ? { type: body.type as RoomType } : {}),
      ...(typeof body.areaM2 === "number" ? { areaM2: body.areaM2 } : {}),
      ...(typeof body.perimeterM === "number" ? { perimeterM: body.perimeterM } : {}),
      ...(typeof body.ceilingHeightM === "number" ? { ceilingHeightM: body.ceilingHeightM } : {}),
      ...(typeof body.widthM === "number" ? { widthM: body.widthM } : {}),
      ...(typeof body.lengthM === "number" ? { lengthM: body.lengthM } : {}),
      ...(typeof body.doorCount === "number" ? { doorCount: body.doorCount } : {}),
      ...(typeof body.windowCount === "number" ? { windowCount: body.windowCount } : {}),
      ...(typeof body.windowAreaM2 === "number" ? { windowAreaM2: body.windowAreaM2 } : {}),
      ...(typeof body.notes === "string" ? { notes: body.notes } : {}),
    };

    const updatedRooms = [...floorPlan.rooms, room];
    const updatedFloorPlan = await updateRooms(org.businessId, id, updatedRooms);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.room_added",
      metadata: { entity: "FloorPlan", entityId: id, roomId: room.id, roomName: room.name, roomType: room.type },
    });

    return jsonOk({ floorPlan: updatedFloorPlan, room });
  } catch (e) {
    return handleApiError(e);
  }
}
