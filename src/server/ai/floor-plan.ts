import "server-only";

import { z } from "zod";
import { readAttachmentFile } from "@/server/storage";
import { chatCompletion } from "@/server/ai/provider";
import { isAiConfigured } from "@/lib/env";
import type { FloorPlanDto, DetectedRoom } from "@/server/floor-plans";
import { convertPdfToImages, preprocessImageForAi } from "@/server/floor-plans";

// ---------------------------------------------------------------------------
// Floor Plan AI — room detection via vision + trade item generation
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Zod schema for AI room detection output
// ---------------------------------------------------------------------------

const detectedRoomSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(120),
  type: z.enum([
    "bedroom", "bathroom", "kitchen", "living_room",
    "dining_room", "hallway", "utility", "garage",
    "office", "loft", "conservatory", "other",
  ]),
  areaM2: z.number().min(0.1).max(10000),
  perimeterM: z.number().min(0.5).max(2000),
  wallAreaM2: z.number().min(0).max(50000),
  ceilingHeightM: z.number().min(1.5).max(6).default(2.4),
  widthM: z.number().min(0.1).max(200),
  lengthM: z.number().min(0.1).max(200),
  doorCount: z.number().int().min(0).max(50),
  windowCount: z.number().int().min(0).max(100),
  windowAreaM2: z.number().min(0).max(1000),
  confidence: z.number().min(0).max(1),
  notes: z.string().max(500).optional(),
});

const detectionResultSchema = z.object({
  rooms: z.array(detectedRoomSchema).min(1).max(50),
});

// ---------------------------------------------------------------------------
// Trade line item generation schemas
// ---------------------------------------------------------------------------

const generatedLineItemSchema = z.object({
  category: z.enum(["LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER"]),
  description: z.string().min(1).max(500),
  quantity: z.number().min(0).max(1000000).default(1),
  unit: z.string().max(32).default(""),
  unitCostPence: z.number().int().min(0).nullable().default(null),
  labourHours: z.number().min(0).max(1000000).nullable().default(null),
  labourRatePencePerHour: z.number().int().min(0).nullable().default(null),
  note: z.string().max(500).optional(),
  attributes: z.array(z.object({
    label: z.string().min(1).max(120),
    value: z.string().min(1).max(500),
  })).max(20).optional(),
});

const _generateResultSchema = z.object({
  lineItems: z.array(generatedLineItemSchema).min(1).max(80),
});

// ---------------------------------------------------------------------------
// Vision prompt for room detection
// ---------------------------------------------------------------------------

const DETECTION_SYSTEM_PROMPT = `You are a construction estimating assistant specialising in UK residential properties.
Analyse floor plan images and detect all rooms with accurate measurements.
Rules:
- Only respond with valid JSON. No markdown, no commentary.
- Use UK units (m, m²).
- Detect room names, types, approximate dimensions, areas, perimeters, and wall surfaces.
- Standard UK ceiling height is 2.4m unless the plan indicates otherwise.
- Count doors and windows visible on the plan.
- Provide a confidence score (0-1) for each room based on image clarity.
- If a calibration scale is provided, use it for accurate measurements.
- Rooms should be realistic for UK properties (typical bedroom 10-20m², bathroom 4-8m², kitchen 8-15m², living room 15-30m²).`;

function buildDetectionPrompt(calibrationScalePxPerM?: number): string {
  let prompt = `Detect all rooms in this floor plan. For each room provide:
- A stable ID (lowercase, underscores, e.g. "room_1", "bedroom_2")
- Human-readable name (e.g. "Living Room", "Bedroom 1", "Kitchen")
- Room type from: bedroom, bathroom, kitchen, living_room, dining_room, hallway, utility, garage, office, loft, conservatory, other
- Floor area in m²
- Perimeter in m (sum of all wall lengths)
- Wall area in m² (perimeter × ceiling height, minus ~15% for doors/windows)
- Ceiling height in m (default 2.4 unless indicated)
- Bounding box width and length in m
- Number of doors visible
- Number of windows visible
- Estimated total window area in m²
- Confidence score (0.0 to 1.0)

Detect EVERY room visible on the plan. Do not skip hallways, utility rooms, or small spaces.`;

  if (calibrationScalePxPerM && calibrationScalePxPerM > 0) {
    prompt += `\n\nCALIBRATION: The user has set a reference scale of ${calibrationScalePxPerM.toFixed(2)} pixels per metre. Use this to calculate accurate measurements from the image.`;
  } else {
    prompt += `\n\nNo calibration scale provided. Estimate measurements from the visual proportions of the floor plan. Note: accuracy will be approximately 70% without calibration.`;
  }

  return prompt;
}

// ---------------------------------------------------------------------------
// Room detection (vision AI)
// ---------------------------------------------------------------------------

export async function detectRoomsFromFloorPlan(
  floorPlan: FloorPlanDto,
  calibrationScalePxPerM?: number,
): Promise<{ rooms: DetectedRoom[]; model: string; raw: string; prompt: string }> {
  // Read the floor plan image bytes
  const { buffer, mimeType } = await readFloorPlanBuffer(floorPlan);

  // Build the prompt
  const userPrompt = buildDetectionPrompt(calibrationScalePxPerM);

  if (!isAiConfigured()) {
    throw new Error("AI vision is required for floor plan detection. Configure OLLAMA_API_KEY, OPENAI_API_KEY or AI_PROVIDERS.");
  }

  // Send to vision model
  const base64Image = buffer.toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  const raw = await chatCompletion({
    messages: [
      { role: "system", content: DETECTION_SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: userPrompt },
          { type: "image_url", image_url: { url: dataUrl, detail: "high" } },
        ],
      },
    ],
    responseFormat: "json_object",
    temperature: 0.2,
    maxTokens: 4000,
  });

  // Parse and validate
  const parsed = parseJsonObject(raw);
  const result = detectionResultSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(`Floor plan detection failed validation: ${result.error.issues.map(i => i.message).join(", ")}`);
  }

  // Recalculate wall areas if they look wrong (AI sometimes miscalculates)
  const rooms = result.data.rooms.map((room) => ({
    ...room,
    wallAreaM2: Math.max(room.wallAreaM2, room.perimeterM * room.ceilingHeightM * 0.85),
  }));

  return {
    rooms,
    model: "vision-ai",
    raw,
    prompt: userPrompt,
  };
}

// ---------------------------------------------------------------------------
// Trade item generation (offline templates + online AI)
// ---------------------------------------------------------------------------

// UK trade pricing (integer pence) — baseline rates
const UK_RATES = {
  hourlyRatePence: 3500, // £35/hr average trade rate
  plasterRatePerM2: 1200, // £12/m²
  paintRatePerM2: 800, // £8/m² (material)
  paintLabourHoursPerM2: 0.08, // ~5 min per m²
  flooringRatePerM2: 2500, // £25/m² (material)
  flooringLabourHoursPerM2: 0.06,
  tileRatePerM2: 4000, // £40/m² (material + labour)
  electricalPerRoom: 45000, // £450 per room (sockets + lights)
  electricalLabourHoursPerRoom: 6,
  plumbingBathroomKit: 85000, // £850
  plumbingKitchenKit: 120000, // £1,200
  plumbingLabourHoursPerBathroom: 8,
  plumbingLabourHoursPerKitchen: 12,
  carpentryPerDoor: 18000, // £180 per door (supply + fit)
  carpentryLabourHoursPerDoor: 2,
  skipHire: 25000, // £250
  disposalPerM2: 500, // £5/m²
  scaffoldDaily: 35000, // £350/day
} as const;

/** Generate trade line items from detected rooms (offline deterministic). */
export function generateTradeItemsFromRooms(
  rooms: DetectedRoom[],
  trades?: string[],
): { lineItems: Array<z.infer<typeof generatedLineItemSchema>> } {
  const items: Array<z.infer<typeof generatedLineItemSchema>> = [];

  const totalArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);
  const totalWallArea = rooms.reduce((sum, r) => sum + r.wallAreaM2, 0);
  const _totalPerimeter = rooms.reduce((sum, r) => sum + r.perimeterM, 0);
  const totalDoors = rooms.reduce((sum, r) => sum + r.doorCount, 0);
  const _totalWindows = rooms.reduce((sum, r) => sum + r.windowCount, 0);
  const _totalWindowArea = rooms.reduce((sum, r) => sum + r.windowAreaM2, 0);

  const bathroomCount = rooms.filter(r => r.type === "bathroom" || r.type === "utility").length;
  const kitchenCount = rooms.filter(r => r.type === "kitchen").length;
  const roomCount = rooms.length;

  // Determine which trades to generate
  const allTrades = trades ?? [
    "plastering", "painting", "electrical", "plumbing",
    "flooring", "carpentry", "disposal",
  ];

  for (const trade of allTrades) {
    switch (trade) {
      case "plastering": {
        const area = Math.round(totalWallArea * 100) / 100;
        if (area > 0) {
          items.push({
            category: "MATERIAL",
            description: "Plaster and materials for full property re-skim",
            quantity: area,
            unit: "m²",
            unitCostPence: UK_RATES.plasterRatePerM2,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Based on detected wall area. Adjust for prep work.",
            attributes: [{ label: "Wall area", value: `${area.toFixed(1)} m²` }],
          });
          const labourHrs = Math.round(area * 0.12 * 10) / 10; // ~7 min per m²
          items.push({
            category: "LABOUR",
            description: "Plastering labour — full property",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
            note: `${labourHrs.toFixed(1)} hours estimated at ${area.toFixed(1)} m² wall area.`,
          });
        }
        break;
      }
      case "painting": {
        const area = Math.round(totalWallArea * 100) / 100;
        if (area > 0) {
          items.push({
            category: "MATERIAL",
            description: "Emulsion, undercoat and sundries (2 coats)",
            quantity: area * 2,
            unit: "m²",
            unitCostPence: Math.round(UK_RATES.paintRatePerM2 / 2),
            labourHours: null,
            labourRatePencePerHour: null,
            note: "2 coats across all walls. Adjust for ceiling height and colour changes.",
            attributes: [{ label: "Coverage", value: `${(area * 2).toFixed(0)} m² (2 coats)` }],
          });
          const labourHrs = Math.round(area * UK_RATES.paintLabourHoursPerM2 * 10) / 10;
          items.push({
            category: "LABOUR",
            description: "Decoration labour — full property",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
        }
        break;
      }
      case "electrical": {
        if (roomCount > 0) {
          items.push({
            category: "MATERIAL",
            description: `Electrical installation — ${roomCount} rooms (sockets, lights, cable)`,
            quantity: roomCount,
            unit: "rooms",
            unitCostPence: UK_RATES.electricalPerRoom,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Consumer unit, sockets, switches, lighting points, cable.",
            attributes: [
              { label: "Rooms", value: String(roomCount) },
              { label: "Standard", value: "BS 7671 (18th Edition)" },
            ],
          });
          const labourHrs = roomCount * UK_RATES.electricalLabourHoursPerRoom;
          items.push({
            category: "LABOUR",
            description: "Electrical installation labour",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
          items.push({
            category: "OTHER",
            description: "Electrical testing and certification (EICR)",
            quantity: 1,
            unit: "no.",
            unitCostPence: 12000,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Part P notification and certificate.",
          });
        }
        break;
      }
      case "plumbing": {
        if (bathroomCount > 0) {
          items.push({
            category: "MATERIAL",
            description: `Bathroom supply and fit — ${bathroomCount} bathroom(s)`,
            quantity: bathroomCount,
            unit: "bathrooms",
            unitCostPence: UK_RATES.plumbingBathroomKit,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Sanitary ware, pipework, connections, waste.",
            attributes: [{ label: "Bathrooms", value: String(bathroomCount) }],
          });
          const labourHrs = bathroomCount * UK_RATES.plumbingLabourHoursPerBathroom;
          items.push({
            category: "LABOUR",
            description: "Plumbing labour — bathroom(s)",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
        }
        if (kitchenCount > 0) {
          items.push({
            category: "MATERIAL",
            description: `Kitchen plumbing supply and fit — ${kitchenCount} kitchen(s)`,
            quantity: kitchenCount,
            unit: "kitchens",
            unitCostPence: UK_RATES.plumbingKitchenKit,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Sink, taps, waste, hot/cold supply, dishwasher/washing machine connections.",
          });
          const labourHrs = kitchenCount * UK_RATES.plumbingLabourHoursPerKitchen;
          items.push({
            category: "LABOUR",
            description: "Plumbing labour — kitchen(s)",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
        }
        break;
      }
      case "flooring": {
        if (totalArea > 0) {
          const areaWithWaste = Math.round(totalArea * 1.1 * 100) / 100;
          items.push({
            category: "MATERIAL",
            description: "Flooring materials (laminate/vinyl/tile) including 10% waste",
            quantity: areaWithWaste,
            unit: "m²",
            unitCostPence: UK_RATES.flooringRatePerM2,
            labourHours: null,
            labourRatePencePerHour: null,
            note: `${areaWithWaste.toFixed(1)} m² including 10% waste factor.`,
            attributes: [{ label: "Waste factor", value: "10%" }],
          });
          const labourHrs = Math.round(totalArea * UK_RATES.flooringLabourHoursPerM2 * 10) / 10;
          items.push({
            category: "LABOUR",
            description: "Flooring installation labour",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
        }
        break;
      }
      case "carpentry": {
        if (totalDoors > 0) {
          items.push({
            category: "MATERIAL",
            description: `Doors and frames — ${totalDoors} doors`,
            quantity: totalDoors,
            unit: "doors",
            unitCostPence: UK_RATES.carpentryPerDoor,
            labourHours: null,
            labourRatePencePerHour: null,
            note: "Internal doors, frames, architraves, ironmongery.",
          });
          const labourHrs = totalDoors * UK_RATES.carpentryLabourHoursPerDoor;
          items.push({
            category: "LABOUR",
            description: "Carpentry labour — doors and frames",
            quantity: labourHrs,
            unit: "hrs",
            unitCostPence: null,
            labourHours: labourHrs,
            labourRatePencePerHour: UK_RATES.hourlyRatePence,
          });
        }
        break;
      }
      case "disposal": {
        if (totalArea > 0) {
          items.push({
            category: "DISPOSAL",
            description: "Skip hire and waste disposal",
            quantity: 1,
            unit: "no.",
            unitCostPence: UK_RATES.skipHire,
            labourHours: null,
            labourRatePencePerHour: null,
            note: `Property total area: ${totalArea.toFixed(1)} m². May need multiple skips.`,
          });
        }
        break;
      }
    }
  }

  return { lineItems: items };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function readFloorPlanBuffer(floorPlan: FloorPlanDto): Promise<{ buffer: Buffer; mimeType: string }> {
  let buffer = await readAttachmentFile(floorPlan.storagePath);

  // If PDF, convert to image first (use first page)
  if (floorPlan.mimeType === "application/pdf") {
    const { firstPage } = await convertPdfToImages(buffer);
    buffer = firstPage;
  }

  // Preprocess for AI: resize if too large, compress to JPEG
  const processed = await preprocessImageForAi(buffer, floorPlan.mimeType);
  return processed;
}

function parseJsonObject(raw: string): unknown {
  let text = raw.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) text = fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  return JSON.parse(text);
}
