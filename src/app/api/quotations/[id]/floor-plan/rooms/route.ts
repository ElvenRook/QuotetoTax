import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { updateRooms, createBlankRoom, type DetectedRoom, type RoomType } from "@/server/floor-plans";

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

const roomsPatchSchema = z.object({
  rooms: z.array(roomSchema),
});

const addRoomSchema = z.object({
  name: z.string().optional(),
  type: z.string().optional(),
  areaM2: z.number().optional(),
  perimeterM: z.number().optional(),
  ceilingHeightM: z.number().optional(),
  widthM: z.number().optional(),
  lengthM: z.number().optional(),
  doorCount: z.number().optional(),
  windowCount: z.number().optional(),
  windowAreaM2: z.number().optional(),
  notes: z.string().optional(),
});

/** PATCH /api/quotations/[id]/floor-plan/rooms — update rooms after user edits */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`floor-plan-rooms:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = roomsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const rooms = parsed.data.rooms as DetectedRoom[];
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
    const parsed = addRoomSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const overrides = parsed.data;
    const { getFloorPlan } = await import("@/server/floor-plans");
    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found for this quotation", 404);

    // Create a new blank room based on current rooms
    const newRoom = createBlankRoom(floorPlan.rooms);

    // Merge with any user-provided overrides
    const room: DetectedRoom = {
      ...newRoom,
      ...(overrides.name !== undefined ? { name: overrides.name } : {}),
      ...(overrides.type !== undefined ? { type: overrides.type as RoomType } : {}),
      ...(overrides.areaM2 !== undefined ? { areaM2: overrides.areaM2 } : {}),
      ...(overrides.perimeterM !== undefined ? { perimeterM: overrides.perimeterM } : {}),
      ...(overrides.ceilingHeightM !== undefined ? { ceilingHeightM: overrides.ceilingHeightM } : {}),
      ...(overrides.widthM !== undefined ? { widthM: overrides.widthM } : {}),
      ...(overrides.lengthM !== undefined ? { lengthM: overrides.lengthM } : {}),
      ...(overrides.doorCount !== undefined ? { doorCount: overrides.doorCount } : {}),
      ...(overrides.windowCount !== undefined ? { windowCount: overrides.windowCount } : {}),
      ...(overrides.windowAreaM2 !== undefined ? { windowAreaM2: overrides.windowAreaM2 } : {}),
      ...(overrides.notes !== undefined ? { notes: overrides.notes } : {}),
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
