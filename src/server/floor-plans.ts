import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, readAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// PDF-to-Image conversion (dynamic import to avoid build issues)
// ---------------------------------------------------------------------------

/** Convert a PDF buffer to PNG images (one per page). Returns first page only for AI processing. */
export async function convertPdfToImages(pdfBuffer: Buffer): Promise<{ firstPage: Buffer; pageCount: number }> {
  const { pdf } = await import("pdf-to-img");
  const uint8Array = new Uint8Array(pdfBuffer);

  const doc = await pdf(uint8Array, { scale: 3 }); // scale 3 = 216 DPI equivalent

  if (doc.length === 0) {
    throw new ApiError("PDF contains no renderable pages", 400);
  }

  // getPage is 1-indexed
  const firstPage = await doc.getPage(1);
  await doc.destroy();

  return {
    firstPage: Buffer.from(firstPage),
    pageCount: doc.length,
  };
}

// ---------------------------------------------------------------------------
// Image preprocessing (sharp)
// ---------------------------------------------------------------------------

const MAX_IMAGE_DIMENSION = 2048;
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Preprocess an image buffer for AI vision: resize if too large, compress if needed.
 * Returns { buffer, mimeType } ready for the AI provider.
 */
export async function preprocessImageForAi(
  inputBuffer: Buffer,
  _inputMimeType: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  // Dynamic import to avoid bundling sharp in edge contexts
  const sharp = (await import("sharp")).default;

  const metadata = await sharp(inputBuffer).metadata();
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;

  let pipeline = sharp(inputBuffer);

  // Resize if either dimension exceeds limit
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    pipeline = pipeline.resize({
      width: width > height ? MAX_IMAGE_DIMENSION : undefined,
      height: height >= width ? MAX_IMAGE_DIMENSION : undefined,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  // Convert to JPEG for consistent compression (smaller than PNG)
  pipeline = pipeline.jpeg({ quality: 85, mozjpeg: true });

  const processed = await pipeline.toBuffer();

  // If still too large, reduce quality iteratively
  if (processed.length > MAX_IMAGE_SIZE_BYTES) {
    const retry = await sharp(inputBuffer)
      .resize({
        width: width > height ? MAX_IMAGE_DIMENSION : undefined,
        height: height >= width ? MAX_IMAGE_DIMENSION : undefined,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 65, mozjpeg: true })
      .toBuffer();

    return { buffer: retry, mimeType: "image/jpeg" };
  }

  return { buffer: processed, mimeType: "image/jpeg" };
}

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
  /** Whether this room was manually added (not AI-detected). */
  isManual?: boolean;
  /** User-defined tag for grouping (e.g. "ground_floor", "first_floor"). */
  floorTag?: string;
}

/** Generate a unique room ID for manually added rooms. */
export function generateRoomId(rooms: DetectedRoom[]): string {
  const existingIds = new Set(rooms.map(r => r.id));
  let counter = rooms.length + 1;
  let id = `room_${counter}`;
  while (existingIds.has(id)) {
    counter++;
    id = `room_${counter}`;
  }
  return id;
}

/** Create a blank room with sensible defaults for manual addition. */
export function createBlankRoom(rooms: DetectedRoom[]): DetectedRoom {
  const existingTypes = rooms.map(r => r.type);
  const typePriorities: RoomType[] = ["bedroom", "bathroom", "kitchen", "living_room", "dining_room", "utility", "office", "other"];
  let type: RoomType = "other";
  for (const t of typePriorities) {
    const count = existingTypes.filter(et => et === t).length;
    if (count === 0 || count < 2) { type = t; break; }
  }

  return {
    id: generateRoomId(rooms),
    name: `${type.charAt(0).toUpperCase() + type.slice(1).replace("_", " ")} ${rooms.length + 1}`,
    type,
    areaM2: 10,
    perimeterM: 13,
    wallAreaM2: 31.2, // 13m × 2.4m × 0.85
    ceilingHeightM: 2.4,
    widthM: 3,
    lengthM: 3.3,
    doorCount: 1,
    windowCount: 1,
    windowAreaM2: 1.5,
    confidence: 1.0,
    notes: "",
    isManual: true,
  };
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

// ---------------------------------------------------------------------------
// Room recalculation
// ---------------------------------------------------------------------------

/** Recalculate derived fields (wallAreaM2, areaM2) from primary inputs. */
export function recalculateRoom(room: DetectedRoom): DetectedRoom {
  // Recalculate wall area: perimeter × ceiling height × 0.85 (minus doors/windows)
  const grossWallArea = room.perimeterM * room.ceilingHeightM;
  const doorArea = room.doorCount * 1.95; // standard door 0.83m × 2.1m ≈ 1.74m², plus frame ~1.95m²
  const windowArea = room.windowAreaM2;
  const netWallArea = Math.max(0, grossWallArea - doorArea - windowArea);

  // Recalculate area from width × length if they look consistent
  const derivedArea = room.widthM * room.lengthM;
  // Use the larger of user-provided area and derived area (prevents zeroing out)
  const areaM2 = Math.max(room.areaM2, derivedArea);

  return {
    ...room,
    areaM2: Math.round(areaM2 * 100) / 100,
    wallAreaM2: Math.round(netWallArea * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// CSV Export
// ---------------------------------------------------------------------------

/** Export detected rooms as a CSV string. */
export function exportRoomsToCsv(rooms: DetectedRoom[]): string {
  const headers = [
    "Room Name",
    "Type",
    "Area (m²)",
    "Perimeter (m)",
    "Wall Area (m²)",
    "Ceiling Height (m)",
    "Width (m)",
    "Length (m)",
    "Doors",
    "Windows",
    "Window Area (m²)",
    "Confidence",
    "Notes",
    "Manual",
  ];

  const rows = rooms.map(r => [
    csvEscape(r.name),
    csvEscape(r.type),
    r.areaM2.toFixed(2),
    r.perimeterM.toFixed(2),
    r.wallAreaM2.toFixed(2),
    r.ceilingHeightM.toFixed(2),
    r.widthM.toFixed(2),
    r.lengthM.toFixed(2),
    String(r.doorCount),
    String(r.windowCount),
    r.windowAreaM2.toFixed(2),
    (r.confidence * 100).toFixed(0) + "%",
    csvEscape(r.notes ?? ""),
    r.isManual ? "Yes" : "No",
  ]);

  // Summary row
  const totalArea = rooms.reduce((s, r) => s + r.areaM2, 0);
  const totalWall = rooms.reduce((s, r) => s + r.wallAreaM2, 0);
  const totalDoors = rooms.reduce((s, r) => s + r.doorCount, 0);
  const totalWindows = rooms.reduce((s, r) => s + r.windowCount, 0);
  rows.push([
    csvEscape("TOTAL"),
    "",
    totalArea.toFixed(2),
    "",
    totalWall.toFixed(2),
    "",
    "",
    "",
    String(totalDoors),
    String(totalWindows),
    "",
    "",
    "",
    "",
  ]);

  return [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
}

function csvEscape(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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
