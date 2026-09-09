import { describe, it, expect } from "vitest";

// ---------------------------------------------------------------------------
// Trade item generation logic — tested directly (no server-only import)
// ---------------------------------------------------------------------------

// Mirror the rates from src/server/ai/floor-plan.ts
const UK_RATES = {
  hourlyRatePence: 3500,
  plasterRatePerM2: 1200,
  paintRatePerM2: 800,
  paintLabourHoursPerM2: 0.08,
  flooringRatePerM2: 2500,
  flooringLabourHoursPerM2: 0.06,
  electricalPerRoom: 45000,
  electricalLabourHoursPerRoom: 6,
  plumbingBathroomKit: 85000,
  plumbingKitchenKit: 120000,
  plumbingLabourHoursPerBathroom: 8,
  plumbingLabourHoursPerKitchen: 12,
  carpentryPerDoor: 18000,
  carpentryLabourHoursPerDoor: 2,
  skipHire: 25000,
  disposalPerM2: 500,
} as const;

interface TestRoom {
  id: string;
  name: string;
  type: string;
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
}

interface LineItem {
  category: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  note?: string;
  attributes?: Array<{ label: string; value: string }>;
}

/** Simplified version of generateTradeItemsFromRooms for testing. */
function generateTradeItems(rooms: TestRoom[], trades?: string[]): LineItem[] {
  const items: LineItem[] = [];
  const totalArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);
  const totalWallArea = rooms.reduce((sum, r) => sum + r.wallAreaM2, 0);
  const totalDoors = rooms.reduce((sum, r) => sum + r.doorCount, 0);
  const bathroomCount = rooms.filter(r => r.type === "bathroom" || r.type === "utility").length;
  const kitchenCount = rooms.filter(r => r.type === "kitchen").length;
  const roomCount = rooms.length;

  const allTrades = trades ?? ["plastering", "painting", "electrical", "plumbing", "flooring", "carpentry", "disposal"];

  for (const trade of allTrades) {
    switch (trade) {
      case "plastering": {
        const area = Math.round(totalWallArea * 100) / 100;
        if (area > 0) {
          items.push({ category: "MATERIAL", description: "Plaster and materials for full property re-skim", quantity: area, unit: "m²", unitCostPence: UK_RATES.plasterRatePerM2, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = Math.round(area * 0.12 * 10) / 10;
          items.push({ category: "LABOUR", description: "Plastering labour — full property", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "painting": {
        const area = Math.round(totalWallArea * 100) / 100;
        if (area > 0) {
          items.push({ category: "MATERIAL", description: "Emulsion, undercoat and sundries (2 coats)", quantity: area * 2, unit: "m²", unitCostPence: Math.round(UK_RATES.paintRatePerM2 / 2), labourHours: null, labourRatePencePerHour: null });
          const labourHrs = Math.round(area * UK_RATES.paintLabourHoursPerM2 * 10) / 10;
          items.push({ category: "LABOUR", description: "Decoration labour — full property", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "electrical": {
        if (roomCount > 0) {
          items.push({ category: "MATERIAL", description: `Electrical installation — ${roomCount} rooms (sockets, lights, cable)`, quantity: roomCount, unit: "rooms", unitCostPence: UK_RATES.electricalPerRoom, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = roomCount * UK_RATES.electricalLabourHoursPerRoom;
          items.push({ category: "LABOUR", description: "Electrical installation labour", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "plumbing": {
        if (bathroomCount > 0) {
          items.push({ category: "MATERIAL", description: `Bathroom supply and fit — ${bathroomCount} bathroom(s)`, quantity: bathroomCount, unit: "bathrooms", unitCostPence: UK_RATES.plumbingBathroomKit, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = bathroomCount * UK_RATES.plumbingLabourHoursPerBathroom;
          items.push({ category: "LABOUR", description: "Plumbing labour — bathroom(s)", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        if (kitchenCount > 0) {
          items.push({ category: "MATERIAL", description: `Kitchen plumbing supply and fit — ${kitchenCount} kitchen(s)`, quantity: kitchenCount, unit: "kitchens", unitCostPence: UK_RATES.plumbingKitchenKit, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = kitchenCount * UK_RATES.plumbingLabourHoursPerKitchen;
          items.push({ category: "LABOUR", description: "Plumbing labour — kitchen(s)", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "flooring": {
        if (totalArea > 0) {
          const areaWithWaste = Math.round(totalArea * 1.1 * 100) / 100;
          items.push({ category: "MATERIAL", description: "Flooring materials (laminate/vinyl/tile) including 10% waste", quantity: areaWithWaste, unit: "m²", unitCostPence: UK_RATES.flooringRatePerM2, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = Math.round(totalArea * UK_RATES.flooringLabourHoursPerM2 * 10) / 10;
          items.push({ category: "LABOUR", description: "Flooring installation labour", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "carpentry": {
        if (totalDoors > 0) {
          items.push({ category: "MATERIAL", description: `Doors and frames — ${totalDoors} doors`, quantity: totalDoors, unit: "doors", unitCostPence: UK_RATES.carpentryPerDoor, labourHours: null, labourRatePencePerHour: null });
          const labourHrs = totalDoors * UK_RATES.carpentryLabourHoursPerDoor;
          items.push({ category: "LABOUR", description: "Carpentry labour — doors and frames", quantity: labourHrs, unit: "hrs", unitCostPence: null, labourHours: labourHrs, labourRatePencePerHour: UK_RATES.hourlyRatePence });
        }
        break;
      }
      case "disposal": {
        if (totalArea > 0) {
          items.push({ category: "DISPOSAL", description: "Site clearance and skip hire", quantity: 1, unit: "no.", unitCostPence: UK_RATES.skipHire, labourHours: null, labourRatePencePerHour: null });
        }
        break;
      }
    }
  }
  return items;
}

function makeRoom(overrides: Partial<TestRoom> = {}): TestRoom {
  return {
    id: "r1",
    name: "Bedroom 1",
    type: "bedroom",
    areaM2: 12.5,
    perimeterM: 14.2,
    wallAreaM2: 34.0,
    ceilingHeightM: 2.4,
    widthM: 3.5,
    lengthM: 3.6,
    doorCount: 1,
    windowCount: 2,
    windowAreaM2: 2.4,
    confidence: 0.85,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("generateTradeItems (offline trade item generation)", () => {
  it("returns empty array for no rooms", () => {
    const items = generateTradeItems([]);
    expect(items).toHaveLength(0);
  });

  it("generates plastering items from wall area", () => {
    const rooms = [makeRoom({ wallAreaM2: 50 })];
    const items = generateTradeItems(rooms, ["plastering"]);

    expect(items).toHaveLength(2);
    expect(items[0].category).toBe("MATERIAL");
    expect(items[0].description).toContain("Plaster");
    expect(items[0].quantity).toBe(50);
    expect(items[0].unitCostPence).toBe(1200);
    expect(items[1].category).toBe("LABOUR");
    expect(items[1].labourHours).toBe(6); // 50 * 0.12 = 6
    expect(items[1].labourRatePencePerHour).toBe(3500);
  });

  it("generates painting items with 2x coverage", () => {
    const rooms = [makeRoom({ wallAreaM2: 40 })];
    const items = generateTradeItems(rooms, ["painting"]);

    expect(items).toHaveLength(2);
    expect(items[0].quantity).toBe(80); // 40 * 2 coats
    expect(items[0].unitCostPence).toBe(400); // 800 / 2 per m²
  });

  it("generates electrical items per room", () => {
    const rooms = [
      makeRoom({ type: "bedroom" }),
      makeRoom({ id: "r2", name: "Kitchen", type: "kitchen" }),
      makeRoom({ id: "r3", name: "Bathroom", type: "bathroom" }),
    ];
    const items = generateTradeItems(rooms, ["electrical"]);

    expect(items).toHaveLength(2);
    expect(items[0].quantity).toBe(3);
    expect(items[0].unitCostPence).toBe(45000);
    expect(items[1].labourHours).toBe(18); // 3 rooms * 6 hrs
  });

  it("generates plumbing items for bathroom", () => {
    const rooms = [makeRoom({ type: "bathroom" })];
    const items = generateTradeItems(rooms, ["plumbing"]);

    const bathroomMaterials = items.filter(i => i.description.includes("Bathroom"));
    expect(bathroomMaterials).toHaveLength(1);
    expect(bathroomMaterials[0].unitCostPence).toBe(85000);
  });

  it("generates plumbing items for kitchen", () => {
    const rooms = [makeRoom({ type: "kitchen" })];
    const items = generateTradeItems(rooms, ["plumbing"]);

    const kitchenMaterials = items.filter(i => i.description.includes("Kitchen"));
    expect(kitchenMaterials).toHaveLength(1);
    expect(kitchenMaterials[0].unitCostPence).toBe(120000);
  });

  it("generates both bathroom and kitchen plumbing", () => {
    const rooms = [
      makeRoom({ type: "bathroom" }),
      makeRoom({ id: "r2", name: "Kitchen", type: "kitchen" }),
    ];
    const items = generateTradeItems(rooms, ["plumbing"]);

    expect(items).toHaveLength(4); // bathroom mat + lab + kitchen mat + lab
  });

  it("generates flooring with 10% waste factor", () => {
    const rooms = [makeRoom({ areaM2: 20 })];
    const items = generateTradeItems(rooms, ["flooring"]);

    expect(items).toHaveLength(2);
    expect(items[0].quantity).toBe(22); // 20 * 1.1 = 22
    expect(items[0].unitCostPence).toBe(2500);
    expect(items[1].labourHours).toBe(1.2); // 20 * 0.06
  });

  it("generates carpentry items per door", () => {
    const rooms = [
      makeRoom({ doorCount: 2 }),
      makeRoom({ id: "r2", doorCount: 1 }),
    ];
    const items = generateTradeItems(rooms, ["carpentry"]);

    expect(items).toHaveLength(2);
    expect(items[0].quantity).toBe(3); // 2 + 1 doors
    expect(items[0].unitCostPence).toBe(18000);
    expect(items[1].labourHours).toBe(6); // 3 * 2 hrs
  });

  it("generates disposal skip hire", () => {
    const rooms = [makeRoom({ areaM2: 15 })];
    const items = generateTradeItems(rooms, ["disposal"]);

    expect(items).toHaveLength(1);
    expect(items[0].category).toBe("DISPOSAL");
    expect(items[0].unitCostPence).toBe(25000);
  });

  it("skips trades not in the trades array", () => {
    const rooms = [makeRoom({ wallAreaM2: 50, areaM2: 20, doorCount: 2 })];
    const items = generateTradeItems(rooms, ["plastering"]);

    // Only plastering material + labour
    expect(items).toHaveLength(2);
    expect(items.every(i => i.description.includes("Plaster") || i.description.includes("Plastering"))).toBe(true);
  });

  it("generates all trades by default", () => {
    const rooms = [
      makeRoom({ type: "bedroom", wallAreaM2: 34, areaM2: 12.5, doorCount: 1 }),
      makeRoom({ id: "r2", type: "bathroom", wallAreaM2: 20, areaM2: 5, doorCount: 1 }),
    ];
    const items = generateTradeItems(rooms);

    // Should have items from all 7 trade categories
    const categories = new Set(items.map(i => i.category));
    expect(categories.has("MATERIAL")).toBe(true);
    expect(categories.has("LABOUR")).toBe(true);
    expect(categories.has("DISPOSAL")).toBe(true);
    expect(items.length).toBeGreaterThan(10);
  });

  it("rounds quantities correctly", () => {
    const rooms = [makeRoom({ wallAreaM2: 33.333 })];
    const items = generateTradeItems(rooms, ["plastering"]);

    expect(items[0].quantity).toBe(33.33); // rounded to 2dp
    expect(items[1].labourHours).toBe(4); // 33.333 * 0.12 = 3.99996 → rounded to 4
  });

  it("uses consistent UK pricing", () => {
    const rooms = [makeRoom({ wallAreaM2: 100, areaM2: 50, doorCount: 5 })];
    const items = generateTradeItems(rooms);

    // Verify all material items use UK rates
    const materialItems = items.filter(i => i.category === "MATERIAL");
    for (const item of materialItems) {
      if (item.unitCostPence !== null) {
        expect(item.unitCostPence).toBeGreaterThan(0);
      }
    }

    // Verify all labour items use the standard hourly rate
    const labourItems = items.filter(i => i.category === "LABOUR");
    for (const item of labourItems) {
      expect(item.labourRatePencePerHour).toBe(3500);
    }
  });
});
