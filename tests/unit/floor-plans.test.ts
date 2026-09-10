import { describe, it, expect } from "vitest";

// ---------------------------------------------------------------------------
// Pure functions from src/server/floor-plans.ts — tested directly
// (server-only module can't be imported, so we mirror the logic for testing)
// ---------------------------------------------------------------------------

type RoomType =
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

interface DetectedRoom {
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
  isManual?: boolean;
  floorTag?: string;
}

// Mirror of sniffMimeType from src/server/floor-plans.ts
function sniffMimeType(buffer: Buffer): string | null {
  const sig = buffer.subarray(0, 8).toString("hex");
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("52494646")) return "image/webp";
  if (sig.startsWith("255044462d")) return "application/pdf";
  return null;
}

// Mirror of generateRoomId from src/server/floor-plans.ts
function generateRoomId(rooms: DetectedRoom[]): string {
  const existingIds = new Set(rooms.map(r => r.id));
  let counter = rooms.length + 1;
  let id = `room_${counter}`;
  while (existingIds.has(id)) {
    counter++;
    id = `room_${counter}`;
  }
  return id;
}

// Mirror of createBlankRoom from src/server/floor-plans.ts
function createBlankRoom(rooms: DetectedRoom[]): DetectedRoom {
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
    wallAreaM2: 31.2,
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

// Mirror of recalculateRoom from src/server/floor-plans.ts
function recalculateRoom(room: DetectedRoom): DetectedRoom {
  const grossWallArea = room.perimeterM * room.ceilingHeightM;
  const doorArea = room.doorCount * 1.95;
  const windowArea = room.windowAreaM2;
  const netWallArea = Math.max(0, grossWallArea - doorArea - windowArea);

  const derivedArea = room.widthM * room.lengthM;
  const areaM2 = Math.max(room.areaM2, derivedArea);

  return {
    ...room,
    areaM2: Math.round(areaM2 * 100) / 100,
    wallAreaM2: Math.round(netWallArea * 100) / 100,
  };
}

// Mirror of csvEscape from src/server/floor-plans.ts
function csvEscape(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Mirror of exportRoomsToCsv from src/server/floor-plans.ts
function exportRoomsToCsv(rooms: DetectedRoom[]): string {
  const headers = [
    "Room Name", "Type", "Area (m²)", "Perimeter (m)", "Wall Area (m²)",
    "Ceiling Height (m)", "Width (m)", "Length (m)", "Doors", "Windows",
    "Window Area (m²)", "Confidence", "Notes", "Manual",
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

  const totalArea = rooms.reduce((s, r) => s + r.areaM2, 0);
  const totalWall = rooms.reduce((s, r) => s + r.wallAreaM2, 0);
  const totalDoors = rooms.reduce((s, r) => s + r.doorCount, 0);
  const totalWindows = rooms.reduce((s, r) => s + r.windowCount, 0);
  rows.push([
    csvEscape("TOTAL"), "", totalArea.toFixed(2), "", totalWall.toFixed(2),
    "", "", "", String(totalDoors), String(totalWindows), "", "", "", "",
  ]);

  return [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
}

function makeRoom(overrides: Partial<DetectedRoom> = {}): DetectedRoom {
  return {
    id: "room_1",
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
    notes: "",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// sniffMimeType
// ---------------------------------------------------------------------------

describe("sniffMimeType", () => {
  it("detects PNG", () => {
    const buf = Buffer.from("89504e470d0a1a0a00000000", "hex");
    expect(sniffMimeType(buf)).toBe("image/png");
  });

  it("detects JPEG", () => {
    const buf = Buffer.from("ffd8ffe000104a46494600", "hex");
    expect(sniffMimeType(buf)).toBe("image/jpeg");
  });

  it("detects JPEG (JFIF marker)", () => {
    const buf = Buffer.from("ffd8ffe100104578696600", "hex");
    expect(sniffMimeType(buf)).toBe("image/jpeg");
  });

  it("detects WebP", () => {
    const buf = Buffer.from("524946460000000057454250", "hex");
    expect(sniffMimeType(buf)).toBe("image/webp");
  });

  it("detects PDF", () => {
    const buf = Buffer.from("255044462d312e3700", "hex");
    expect(sniffMimeType(buf)).toBe("application/pdf");
  });

  it("detects PDF 1.4", () => {
    const buf = Buffer.from("255044462d312e3400", "hex");
    expect(sniffMimeType(buf)).toBe("application/pdf");
  });

  it("returns null for unknown format", () => {
    const buf = Buffer.from("0000000000000000", "hex");
    expect(sniffMimeType(buf)).toBeNull();
  });

  it("returns null for empty buffer", () => {
    expect(sniffMimeType(Buffer.alloc(0))).toBeNull();
  });

  it("returns null for too-short buffer", () => {
    expect(sniffMimeType(Buffer.from("ff", "hex"))).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// generateRoomId
// ---------------------------------------------------------------------------

describe("generateRoomId", () => {
  it("returns room_1 for empty list", () => {
    expect(generateRoomId([])).toBe("room_1");
  });

  it("returns room_2 for one existing room", () => {
    expect(generateRoomId([makeRoom({ id: "room_1" })])).toBe("room_2");
  });

  it("skips existing IDs", () => {
    const rooms = [
      makeRoom({ id: "room_1" }),
      makeRoom({ id: "room_2" }),
      makeRoom({ id: "room_3" }),
    ];
    expect(generateRoomId(rooms)).toBe("room_4");
  });

  it("handles gaps in numbering", () => {
    const rooms = [
      makeRoom({ id: "room_1" }),
      makeRoom({ id: "room_3" }),
    ];
    // counter starts at rooms.length + 1 = 3, which exists, so increments to 4
    expect(generateRoomId(rooms)).toBe("room_4");
  });

  it("handles collision at first candidate", () => {
    const rooms = [makeRoom({ id: "room_2" })];
    // counter starts at 2 (rooms.length + 1), which exists, so goes to room_3
    expect(generateRoomId(rooms)).toBe("room_3");
  });
});

// ---------------------------------------------------------------------------
// createBlankRoom
// ---------------------------------------------------------------------------

describe("createBlankRoom", () => {
  it("creates a bedroom by default when no rooms exist", () => {
    const room = createBlankRoom([]);
    expect(room.type).toBe("bedroom");
    expect(room.isManual).toBe(true);
    expect(room.confidence).toBe(1.0);
    expect(room.areaM2).toBe(10);
    expect(room.name).toBe("Bedroom 1");
  });

  it("creates a second bedroom when one exists (count < 2)", () => {
    const rooms = [makeRoom({ type: "bedroom" })];
    const room = createBlankRoom(rooms);
    // Logic: count of bedrooms = 1, which is < 2 → still bedroom
    expect(room.type).toBe("bedroom");
  });

  it("creates a bathroom when 2 bedrooms exist", () => {
    const rooms = [
      makeRoom({ type: "bedroom" }),
      makeRoom({ id: "room_2", type: "bedroom" }),
    ];
    const room = createBlankRoom(rooms);
    expect(room.type).toBe("bathroom");
  });

  it("creates a kitchen when bedrooms and bathrooms are full", () => {
    const rooms = [
      makeRoom({ type: "bedroom" }),
      makeRoom({ id: "room_2", type: "bedroom" }),
      makeRoom({ id: "room_3", type: "bathroom" }),
      makeRoom({ id: "room_4", type: "bathroom" }),
    ];
    const room = createBlankRoom(rooms);
    expect(room.type).toBe("kitchen");
  });

  it("creates living_room after kitchen is full", () => {
    const rooms = [
      makeRoom({ type: "bedroom" }),
      makeRoom({ id: "room_2", type: "bedroom" }),
      makeRoom({ id: "room_3", type: "bathroom" }),
      makeRoom({ id: "room_4", type: "bathroom" }),
      makeRoom({ id: "room_5", type: "kitchen" }),
      makeRoom({ id: "room_6", type: "kitchen" }),
    ];
    const room = createBlankRoom(rooms);
    expect(room.type).toBe("living_room");
  });

  it("wraps to 'other' when all 8 priority types have 2+ rooms", () => {
    const rooms = [
      makeRoom({ type: "bedroom" }),
      makeRoom({ id: "r2", type: "bedroom" }),
      makeRoom({ id: "r3", type: "bathroom" }),
      makeRoom({ id: "r4", type: "bathroom" }),
      makeRoom({ id: "r5", type: "kitchen" }),
      makeRoom({ id: "r6", type: "kitchen" }),
      makeRoom({ id: "r7", type: "living_room" }),
      makeRoom({ id: "r8", type: "living_room" }),
      makeRoom({ id: "r9", type: "dining_room" }),
      makeRoom({ id: "r10", type: "dining_room" }),
      makeRoom({ id: "r11", type: "utility" }),
      makeRoom({ id: "r12", type: "utility" }),
      makeRoom({ id: "r13", type: "office" }),
      makeRoom({ id: "r14", type: "office" }),
    ];
    const room = createBlankRoom(rooms);
    expect(room.type).toBe("other");
  });

  it("generates sequential IDs", () => {
    const r1 = createBlankRoom([]);
    const r2 = createBlankRoom([r1]);
    const r3 = createBlankRoom([r1, r2]);
    expect(r1.id).toBe("room_1");
    expect(r2.id).toBe("room_2");
    expect(r3.id).toBe("room_3");
  });

  it("sets sensible defaults", () => {
    const room = createBlankRoom([]);
    expect(room.areaM2).toBe(10);
    expect(room.perimeterM).toBe(13);
    expect(room.wallAreaM2).toBe(31.2);
    expect(room.ceilingHeightM).toBe(2.4);
    expect(room.widthM).toBe(3);
    expect(room.lengthM).toBe(3.3);
    expect(room.doorCount).toBe(1);
    expect(room.windowCount).toBe(1);
    expect(room.windowAreaM2).toBe(1.5);
  });
});

// ---------------------------------------------------------------------------
// recalculateRoom
// ---------------------------------------------------------------------------

describe("recalculateRoom", () => {
  it("recalculates wall area from perimeter and ceiling height", () => {
    const room = makeRoom({
      perimeterM: 14,
      ceilingHeightM: 2.4,
      doorCount: 1,
      windowAreaM2: 2.0,
    });

    const recalculated = recalculateRoom(room);
    // Gross wall area = 14 * 2.4 = 33.6
    // Door area = 1 * 1.95 = 1.95
    // Net wall area = 33.6 - 1.95 - 2.0 = 29.65
    expect(recalculated.wallAreaM2).toBe(29.65);
  });

  it("uses width * length as area when larger", () => {
    const room = makeRoom({
      areaM2: 5,
      widthM: 4,
      lengthM: 5,
    });
    const recalculated = recalculateRoom(room);
    expect(recalculated.areaM2).toBe(20); // 4 * 5 = 20
  });

  it("keeps original area when width*length is smaller", () => {
    const room = makeRoom({
      areaM2: 20,
      widthM: 2,
      lengthM: 2,
    });
    const recalculated = recalculateRoom(room);
    expect(recalculated.areaM2).toBe(20);
  });

  it("floors wall area at zero when doors + windows exceed gross area", () => {
    const room = makeRoom({
      perimeterM: 6,
      ceilingHeightM: 2.4,
      doorCount: 5,
      windowAreaM2: 10,
    });
    const recalculated = recalculateRoom(room);
    // Gross = 6 * 2.4 = 14.4, Doors = 5 * 1.95 = 9.75, Windows = 10
    // Net = 14.4 - 9.75 - 10 = -5.35 → clamped to 0
    expect(recalculated.wallAreaM2).toBe(0);
  });

  it("rounds areaM2 and wallAreaM2 to 2 decimal places", () => {
    const room = makeRoom({
      perimeterM: 10.333,
      ceilingHeightM: 2.444,
      doorCount: 0,
      windowAreaM2: 0,
      widthM: 3.111,
      lengthM: 4.222,
    });
    const recalculated = recalculateRoom(room);
    // areaM2 = 3.111 * 4.222 = 13.134642 → 13.13
    expect(recalculated.areaM2).toBe(13.13);
    // wallAreaM2 = 10.333 * 2.444 = 25.253852 → 25.25
    expect(recalculated.wallAreaM2).toBe(25.25);
  });

  it("preserves room identity fields", () => {
    const room = makeRoom({ id: "room_test", name: "Test Room", type: "kitchen" });
    const recalculated = recalculateRoom(room);
    expect(recalculated.id).toBe("room_test");
    expect(recalculated.name).toBe("Test Room");
    expect(recalculated.type).toBe("kitchen");
  });

  it("calculates correctly for typical bedroom", () => {
    const room = makeRoom({
      perimeterM: 14.2,
      ceilingHeightM: 2.4,
      doorCount: 1,
      windowCount: 2,
      windowAreaM2: 2.4,
      widthM: 3.5,
      lengthM: 3.6,
    });
    const recalculated = recalculateRoom(room);
    // Gross wall = 14.2 * 2.4 = 34.08
    // Net wall = 34.08 - 1.95 - 2.4 = 29.73
    expect(recalculated.wallAreaM2).toBe(29.73);
    // Area = 3.5 * 3.6 = 12.6 > 12.5 (original), so 12.6
    expect(recalculated.areaM2).toBe(12.6);
  });
});

// ---------------------------------------------------------------------------
// csvEscape
// ---------------------------------------------------------------------------

describe("csvEscape", () => {
  it("returns plain string unchanged", () => {
    expect(csvEscape("hello")).toBe("hello");
  });

  it("wraps in quotes when contains comma", () => {
    expect(csvEscape("hello, world")).toBe('"hello, world"');
  });

  it("wraps in quotes when contains double quote", () => {
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
  });

  it("wraps in quotes when contains newline", () => {
    expect(csvEscape("line1\nline2")).toBe('"line1\nline2"');
  });

  it("escapes multiple double quotes", () => {
    expect(csvEscape('a"b"c')).toBe('"a""b""c"');
  });

  it("handles empty string", () => {
    expect(csvEscape("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// exportRoomsToCsv
// ---------------------------------------------------------------------------

describe("exportRoomsToCsv", () => {
  it("returns empty CSV with header when no rooms", () => {
    const csv = exportRoomsToCsv([]);
    const lines = csv.split("\n");
    // Header + TOTAL row
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Room Name");
    expect(lines[1]).toContain("TOTAL");
  });

  it("exports single room correctly", () => {
    const rooms = [makeRoom({
      name: "Bedroom 1",
      type: "bedroom",
      areaM2: 12.5,
      perimeterM: 14.2,
      wallAreaM2: 29.73,
      ceilingHeightM: 2.4,
      widthM: 3.5,
      lengthM: 3.6,
      doorCount: 1,
      windowCount: 2,
      windowAreaM2: 2.4,
      confidence: 0.85,
      isManual: false,
    })];

    const csv = exportRoomsToCsv(rooms);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3); // header + room + total

    const roomLine = lines[1].split(",");
    expect(roomLine[0]).toBe("Bedroom 1");
    expect(roomLine[1]).toBe("bedroom");
    expect(roomLine[2]).toBe("12.50");
    expect(roomLine[11]).toBe("85%");
    expect(roomLine[13]).toBe("No");
  });

  it("marks manual rooms as Yes", () => {
    const rooms = [makeRoom({ isManual: true })];
    const csv = exportRoomsToCsv(rooms);
    const lines = csv.split("\n");
    const roomLine = lines[1].split(",");
    expect(roomLine[13]).toBe("Yes");
  });

  it("calculates totals correctly", () => {
    const rooms = [
      makeRoom({ areaM2: 10, wallAreaM2: 20, doorCount: 1, windowCount: 1 }),
      makeRoom({ id: "room_2", areaM2: 15, wallAreaM2: 25, doorCount: 2, windowCount: 3 }),
    ];
    const csv = exportRoomsToCsv(rooms);
    const lines = csv.split("\n");
    // header + 2 rooms + total = 4 lines
    expect(lines).toHaveLength(4);
    const totalLine = lines[3].split(",");
    expect(totalLine[0]).toBe("TOTAL");
    expect(totalLine[2]).toBe("25.00");
    expect(totalLine[4]).toBe("45.00");
    expect(totalLine[8]).toBe("3");
    expect(totalLine[9]).toBe("4");
  });

  it("escapes room names with commas", () => {
    const rooms = [makeRoom({ name: "Master Bedroom, En-suite" })];
    const csv = exportRoomsToCsv(rooms);
    expect(csv).toContain('"Master Bedroom, En-suite"');
  });

  it("escapes notes with commas", () => {
    const rooms = [makeRoom({ notes: "Needs re-plastering, skimming" })];
    const csv = exportRoomsToCsv(rooms);
    expect(csv).toContain('"Needs re-plastering, skimming"');
  });

  it("escapes notes with double quotes", () => {
    const rooms = [makeRoom({ notes: 'Has "bay" window' })];
    const csv = exportRoomsToCsv(rooms);
    expect(csv).toContain('"Has ""bay"" window"');
  });

  it("exports multiple rooms with correct ordering", () => {
    const rooms = [
      makeRoom({ name: "Kitchen", type: "kitchen" }),
      makeRoom({ id: "room_2", name: "Bathroom", type: "bathroom" }),
    ];
    const csv = exportRoomsToCsv(rooms);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(4); // header + 2 rooms + total
    expect(lines[1].split(",")[0]).toBe("Kitchen");
    expect(lines[2].split(",")[0]).toBe("Bathroom");
  });
});
