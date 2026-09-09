import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, readAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Floor Plan — upload, detect rooms, generate trade items
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DetectedRoom {
  id: string;
  name: string;
  type: RoomType;
  areaM2: number;
  perimeterM: number;
  wallAreaM2: number;
  ceilingHeightM: number;
  widthM: number;
  lengthM: number;
  doorCount: number;
  windowCount: number;
  windowAreaM2: number;
  confidence: number;
  notes?: string;
}

export type RoomType =
  | "bedroom"
  | "bathroom"
  | "kitchen"
  | "living_room"
  | "dining_room"
  | "hallway"
  | "utility"
  | "garage"
  | "office"
  | "loft"
  | "conservatory"
  | "other";

export interface FloorPlanDto {
  id: string;
  businessId: string;
  quotationId: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  calibrationScalePxPerM: number | null;
  calibrationNote: string | null;
  status: string;
  rooms: DetectedRoom[];
  rawAiResponse: string | null;
  model: string | null;
  createdAt: string;
  processedAt: string | null;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAX_FLOOR_PLAN_BYTES = 20 * 1024 * 1024; // 20 MB
export const ALLOWED_FLOOR_PLAN_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function sniffMimeType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  if (sig.startsWith("255044462d")) return "application/pdf";
  return null;
}

function parseRooms(json: string | null): DetectedRoom[] {
  if (!json) return [];
  try {
    return JSON.parse(json) as DetectedRoom[];
  } catch {
    return [];
  }
}

function serializeFloorPlan(row: {
  id: string;
  businessId: string;
  quotationId: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  calibrationScalePxPerM: number | null;
  calibrationNote: string | null;
  status: string;
  roomsJson: string | null;
  rawAiResponse: string | null;
  model: string | null;
  createdAt: Date;
  processedAt: Date | null;
}): FloorPlanDto {
  return {
    id: row.id,
    businessId: row.businessId,
    quotationId: row.quotationId,
    storagePath: row.storagePath,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    calibrationScalePxPerM: row.calibrationScalePxPerM,
    calibrationNote: row.calibrationNote,
    status: row.status,
    rooms: parseRooms(row.roomsJson),
    rawAiResponse: row.rawAiResponse,
    model: row.model,
    createdAt: row.createdAt.toISOString(),
    processedAt: row.processedAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// DAO
// ---------------------------------------------------------------------------

/** Upload a floor plan image/PDF for a quotation. */
export async function uploadFloorPlan(
  businessId: string,
  quotationId: string,
  file: File,
): Promise<FloorPlanDto> {
  // Verify quote exists and belongs to this business
  const quote = await db.quotation.findFirst({ where: { id: quotationId, businessId } });
  if (!quote) throw new ApiError("Quotation not found", 404);

  // Check file size
  if (file.size > MAX_FLOOR_PLAN_BYTES) {
    throw new ApiError(`Floor plan must be under ${MAX_FLOOR_PLAN_BYTES / 1024 / 1024}MB`, 400);
  }

  // Buffer and sniff content type
  const arrayBuf = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const mimeType = sniffMimeType(buffer);
  if (!mimeType || !ALLOWED_FLOOR_PLAN_TYPES.has(mimeType)) {
    throw new ApiError("Unsupported file type. Upload a JPEG, PNG, WebP, or PDF.", 400);
  }

  // Delete any existing floor plan for this quote (one per quote)
  const existing = await db.floorPlan.findFirst({ where: { quotationId } });
  if (existing) {
    await deleteAttachmentFile(existing.storagePath).catch(() => {});
    await db.floorPlan.delete({ where: { id: existing.id } });
  }

  // Save file to storage
  const storagePath = await saveAttachmentFile(businessId, quotationId, file.name, buffer);

  // Create DB record
  const row = await db.floorPlan.create({
    data: {
      businessId,
      quotationId,
      storagePath,
      originalFilename: file.name,
      mimeType,
      sizeBytes: file.size,
      status: "UPLOADING",
    },
  });

  log("info", "floor_plan.uploaded", { floorPlanId: row.id, quotationId, size: file.size });
  return serializeFloorPlan(row);
}

/** Get the floor plan for a quotation. */
export async function getFloorPlan(
  businessId: string,
  quotationId: string,
): Promise<FloorPlanDto | null> {
  const row = await db.floorPlan.findFirst({ where: { quotationId, businessId } });
  if (!row) return null;
  return serializeFloorPlan(row);
}

/** Get floor plan image bytes for serving. */
export async function getFloorPlanImage(
  businessId: string,
  floorPlanId: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const row = await db.floorPlan.findFirst({ where: { id: floorPlanId, businessId } });
  if (!row) throw new ApiError("Floor plan not found", 404);

  const buffer = await readAttachmentFile(row.storagePath);
  return { buffer, mimeType: row.mimeType };
}

/** Delete a floor plan and its file. */
export async function deleteFloorPlan(
  businessId: string,
  floorPlanId: string,
): Promise<void> {
  const row = await db.floorPlan.findFirst({ where: { id: floorPlanId, businessId } });
  if (!row) throw new ApiError("Floor plan not found", 404);

  await deleteAttachmentFile(row.storagePath).catch(() => {});
  await db.floorPlan.delete({ where: { id: floorPlanId } });
  log("info", "floor_plan.deleted", { floorPlanId });
}

/** Update floor plan status. */
export async function updateFloorPlanStatus(
  floorPlanId: string,
  status: string,
): Promise<void> {
  await db.floorPlan.update({
    where: { id: floorPlanId },
    data: { status: status as never },
  });
}

/** Save detected rooms to a floor plan. */
export async function saveDetectedRooms(
  floorPlanId: string,
  rooms: DetectedRoom[],
  model: string,
  rawResponse: string,
): Promise<void> {
  await db.floorPlan.update({
    where: { id: floorPlanId },
    data: {
      status: "READY",
      roomsJson: JSON.stringify(rooms),
      model,
      rawAiResponse: rawResponse,
      processedAt: new Date(),
    },
  });
}

/** Update calibration data. */
export async function updateCalibration(
  businessId: string,
  floorPlanId: string,
  scalePxPerM: number,
  note: string,
): Promise<FloorPlanDto> {
  const row = await db.floorPlan.findFirst({ where: { id: floorPlanId, businessId } });
  if (!row) throw new ApiError("Floor plan not found", 404);

  const updated = await db.floorPlan.update({
    where: { id: floorPlanId },
    data: {
      calibrationScalePxPerM: scalePxPerM,
      calibrationNote: note,
    },
  });

  return serializeFloorPlan(updated);
}

/** Update rooms (after user edits). */
export async function updateRooms(
  businessId: string,
  floorPlanId: string,
  rooms: DetectedRoom[],
): Promise<FloorPlanDto> {
  const row = await db.floorPlan.findFirst({ where: { id: floorPlanId, businessId } });
  if (!row) throw new ApiError("Floor plan not found", 404);

  const updated = await db.floorPlan.update({
    where: { id: floorPlanId },
    data: { roomsJson: JSON.stringify(rooms) },
  });

  return serializeFloorPlan(updated);
}
