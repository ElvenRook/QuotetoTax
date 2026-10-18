import "server-only";

import { AI_SCHEMAS, type AiAction, type AiOutput } from "@/server/ai/schemas";
import { sanitiseUserText, AiValidationError, type QuoteBrief } from "@/server/ai/service";
import { formatPenceAsGBP } from "@/lib/money";
import { TRADES } from "@/lib/spec";
/**
 * Keyless "starter" AI — deterministic, offline content generation.
 *
 * Used when no LLM provider is configured (no OPENAI_API_KEY). It produces
 * genuinely useful UK-trade starter content (scope, schedule, risk assessment,
 * line-item suggestions) derived from the job brief, with no external calls.
 *
 * Every output is validated against the same strict Zod schemas as the LLM
 * path, so the rest of the app cannot tell the difference, and nothing is ever
 * trusted or applied without owner review.
 */

const MONEY = {
  hourlyRatePence: 4800, // £48/hr — average UK tradesperson
  boiler: 125_000, // pence
  magneticFilter: 9_000,
  consumerUnit: 38_000,
  socketsEach: 7_000,
  hour: 1,
} as const;

type Trade = "boiler" | "electrical" | "plumbing" | "roof" | "paint" | "build" | "garden" | "general";

function detectTrades(text: string): Trade[] {
  const t = text.toLowerCase();
  const found: Trade[] = [];
  const rules: Array<[Trade, RegExp]> = [
    ["boiler", /boil|heating|radiator|central heating|hive|nest|thermostat/],
    ["electrical", /electri|consumer unit|sockett|wiring|certificate|eicr|fusebox|lighting/],
    ["plumbing", /plumb|bathroom|kitchen|tap|toilet|wc|shower|leak|pipe/],
    ["roof", /roof|gutter|felt|tile|chimney/],
    ["paint", /paint|decorat|emulsion|gloss/],
    ["build", /build|extend|wall|brick|foundation|concrete|room/],
    ["garden", /garden|fence|patio|deck|lawn|shed/],
  ];
  for (const [trade, re] of rules) {
    if (re.test(t)) found.push(trade);
  }
  if (found.length === 0) found.push("general");
  return found;
}

export function runOfflineAction<A extends AiAction>(
  action: A,
  brief: QuoteBrief,
  input: Record<string, unknown>,
): { output: AiOutput<A>; raw: string } {
  const instructions = input.instructions ? sanitiseUserText(String(input.instructions), 2000) : undefined;
  const trades = detectTrades(brief.description ?? "");
  const primary = trades[0];
  const title = brief.title || briefDescriptionFromTrades(trades);
  const description = brief.description || starterDescription(primary);

  let output: unknown;
  switch (action) {
    case "generateQuote":
      output = generateQuote(title, description, brief, instructions);
      break;
    case "suggestLineItems":
      output = { lineItems: suggestedLineItems(brief, instructions) };
      break;
    case "improveDescription":
      output = improveDescription(description, instructions);
      break;
    case "draftScope":
      output = draftScope(title, description, brief, instructions);
      break;
    case "draftSchedule":
      output = draftSchedule(title, description, instructions);
      break;
    case "draftMethodStatement":
      output = draftMethodStatement(title, description, instructions);
      break;
    case "draftRiskAssessment":
      output = draftRiskAssessment(primary);
      break;
    case "draftSpec":
      output = draftSpecFields(brief, input);
      break;
    case "draftInvoice":
      output = draftInvoice(title, brief, input);
      break;
    case "draftChaser":
      output = draftChaser(input);
      break;
    case "summarizeReceivables":
      output = summarizeReceivables(input);
      break;
    case "generateChecklist":
      output = draftChecklist(brief, title, description);
      break;
    default:
      throw new AiValidationError(undefined, `Offline AI does not support action "${action}".`);
  }

  const schema = AI_SCHEMAS[action];
  const result = schema.safeParse(output);
  if (!result.success) {
    // Offline generators are deterministic — this is a coding error, not a model error.
    throw new AiValidationError(result.error, "Offline AI produced invalid output.");
  }

  return { output: result.data as AiOutput<A>, raw: JSON.stringify(result.data) };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function briefDescriptionFromTrades(trades: Trade[]): string {
  const labels: Record<Trade, string> = {
    boiler: "Supply and install a replacement gas boiler with a magnetic filter and power flush",
    electrical: "Electrical installation and certification work to BS 7671",
    plumbing: "Plumbing installation and repair work to current UK standards",
    roof: "Roofing repair and renewal works",
    paint: "Interior and exterior decoration works",
    build: "General building and construction works",
    garden: "Garden and external works",
    general: "General works",
  };
  return labels[trades[0]] ?? labels.general;
}

function starterDescription(trade: Trade): string {
  const map: Record<Trade, string> = {
    boiler:
      "Remove the existing boiler, supply and install a new high-efficiency combi boiler, add a magnetic filter and perform a system flush. All works to be completed in accordance with Gas Safe Register guidance and current Building Regulations.",
    electrical:
      "Carry out the electrical works as described, including all necessary testing, certification and notification of the works to the relevant body. All works carried out to BS 7671 (18th edition).",
    plumbing:
      "Supply and install the plumbing as described, including isolating supplies, carrying out the work and testing for leaks. All works carried out to current UK plumbing standards and Water Supply (Water Fittings) Regulations.",
    roof:
      "Carry out the roofing works as described, including removing damaged materials, preparing the surfaces and installing new materials to a watertight finish.",
    paint:
      "Prepare surfaces and apply the specified decoration as described, including masking, priming and two coats of finish.",
    build:
      "Carry out the building works as described, including any necessary making good and leaving the site clean and tidy on completion.",
    garden:
      "Carry out the external works as described, including any necessary ground preparation and finishing, and leaving the area clean and tidy.",
    general:
      "Carry out the works as described. All works to be completed to a professional standard, leaving the area clean and tidy on completion.",
  };
  return map[trade];
}

function noteFor(instructions?: string): string | undefined {
  return instructions ? `Reflect the instruction: ${instructions}` : undefined;
}

// ---------------------------------------------------------------------------
// Trade-specific spec sheets (offline starter)
// ---------------------------------------------------------------------------

interface SpecTemplateField {
  key: string;
  label: string;
  type: "number" | "text" | "select" | "boolean";
  unit?: string;
  options?: string[];
  hint?: string;
}

const SPEC_TEMPLATES: Record<string, SpecTemplateField[]> = {
  roofing: [
    { key: "roofAreaM2", label: "Roof area", type: "number", unit: "m²", hint: "Total area of roof being worked on" },
    { key: "roofPitch", label: "Roof pitch", type: "select", options: ["Low", "Medium", "High", "Steep"], hint: "Affects access and working method" },
    { key: "roofingMaterial", label: "Roofing material", type: "select", options: ["Clay tiles", "Concrete tiles", "Slate", "Felt", "Lead"], hint: "What the roof is being covered in" },
    { key: "scaffoldRequired", label: "Scaffold required", type: "boolean", hint: "Full scaffold vs ladders for short-duration work" },
    { key: "wasteRemoval", label: "Waste removal", type: "boolean", hint: "Skip / removal of old materials" },
    { key: "guttersIncluded", label: "Guttering & downpipes included", type: "boolean", hint: "Whether guttering is part of this job" },
  ],
  electrical: [
    { key: "consumerUnit", label: "Consumer unit replacement", type: "boolean", hint: "Upgrading the fuse box" },
    { key: "newCircuits", label: "New circuits", type: "number", unit: "circuits", hint: "How many new circuits are being added" },
    { key: "socketPoints", label: "Socket / light points", type: "number", unit: "points", hint: "Total points being installed or moved" },
    { key: "cableLength", label: "Cable length", type: "number", unit: "m", hint: "Estimated cabling required" },
    { key: "testing", label: "Testing & certification", type: "boolean", hint: "EICR / Part P notification included" },
    { key: "access", label: "Access to all areas", type: "text", hint: "Any restrictions that affect the work" },
  ],
  plumbing: [
    { key: "scope", label: "Scope", type: "select", options: ["Bathroom refit", "Kitchen plumbing", "Boiler / heating", "Repair / leak", "New pipework"], hint: "What the plumbing work covers" },
    { key: "roomsAffected", label: "Rooms affected", type: "number", unit: "rooms", hint: "How many rooms are involved" },
    { key: "boilerWork", label: "Boiler / heating work", type: "boolean", hint: "Whether a boiler or heating system is involved" },
    { key: "isolations", label: "Isolations required", type: "number", unit: "days", hint: "Time water/gas is isolated" },
    { key: "wasteRemoval", label: "Old fittings removal & disposal", type: "boolean", hint: "Removal of old sanitary ware" },
  ],
  painting: [
    { key: "rooms", label: "Rooms / areas", type: "number", unit: "rooms", hint: "Number of rooms or areas to decorate" },
    { key: "wallAreaM2", label: "Wall area", type: "number", unit: "m²", hint: "Approx. wall surface area" },
    { key: "coats", label: "Coats", type: "select", options: ["1 coat", "2 coats", "3 coats"], hint: "Finish coats on top of prep" },
    { key: "prepRequired", label: "Preparation required", type: "boolean", hint: "Filling, sanding, stripping or priming" },
    { key: "ceilingIncluded", label: "Ceilings included", type: "boolean", hint: "Whether ceilings are painted too" },
  ],
  building: [
    { key: "workType", label: "Work type", type: "select", options: ["Extension", "Refurbishment", "Repair", "New build"], hint: "Nature of the building work" },
    { key: "floorAreaM2", label: "Floor area", type: "number", unit: "m²", hint: "Approx. floor area involved" },
    { key: "groundworks", label: "Groundworks / foundations", type: "boolean", hint: "Whether foundations or groundworks are needed" },
    { key: "structural", label: "Structural alterations", type: "boolean", hint: "Walls, beams, or lintels being moved" },
    { key: "wasteRemoval", label: "Skip & waste removal", type: "boolean", hint: "Site clearance" },
    { key: "access", label: "Site access", type: "text", hint: "Parking, access for deliveries and plant" },
  ],
  cleaning: [
    { key: "rooms", label: "Rooms / property size", type: "number", unit: "rooms", hint: "How many rooms need cleaning" },
    { key: "frequency", label: "Frequency", type: "select", options: ["One-off", "Weekly", "Fortnightly", "Monthly"], hint: "How often the clean happens" },
    { key: "labourHours", label: "Labour hours", type: "number", unit: "hrs", hint: "Estimated hours per clean" },
    { key: "consumables", label: "Consumables included", type: "boolean", hint: "Cleaning products & materials" },
    { key: "deepClean", label: "Deep clean / end of tenancy", type: "boolean", hint: "Heavy cleaning vs regular clean" },
  ],
  landscaping: [
    { key: "areaM2", label: "Garden area", type: "number", unit: "m²", hint: "Approx. area of the works" },
    { key: "workType", label: "Work type", type: "select", options: ["Fencing", "Patio / paving", "Decking", "Turf / lawn", "Garden clearance"], hint: "Main scope of the job" },
    { key: "groundPrep", label: "Ground preparation", type: "boolean", hint: "Digging, levelling, hardcore" },
    { key: "wasteRemoval", label: "Waste removal", type: "boolean", hint: "Removal of old materials / green waste" },
  ],
  carpentry: [
    { key: "workType", label: "Work type", type: "select", options: ["Doors & frames", "Kitchen fitting", "Shelving / storage", "Flooring", "Roofing timber / trusses"], hint: "What the carpentry covers" },
    { key: "roomsAffected", label: "Rooms affected", type: "number", unit: "rooms", hint: "How many rooms are involved" },
    { key: "materialsSupplied", label: "Materials supplied", type: "boolean", hint: "Whether timber & fixings are included" },
    { key: "makingGood", label: "Making good", type: "boolean", hint: "Plaster / finish after fitting" },
  ],
  tiling: [
    { key: "areaM2", label: "Area to tile", type: "number", unit: "m²", hint: "Wall / floor area being tiled" },
    { key: "surface", label: "Surface", type: "select", options: ["Wall", "Floor", "Wet room", "Kitchen splashback"], hint: "Where the tiles are going" },
    { key: "tilesSupplied", label: "Tiles supplied", type: "boolean", hint: "Whether tiles are included in the price" },
    { key: "prepRequired", label: "Preparation / substrate", type: "boolean", hint: "Boarding, levelling, or removing old tiles" },
  ],
  general: [
    { key: "labourHours", label: "Estimated labour", type: "number", unit: "hrs", hint: "Estimated hours of work" },
    { key: "workers", label: "Workers", type: "number", unit: "people", hint: "How many people on site" },
    { key: "materialsIncluded", label: "Materials included", type: "boolean", hint: "Whether materials are supplied" },
    { key: "access", label: "Site access", type: "text", hint: "Parking, deliveries, working hours" },
  ],
};

const TRADE_VALUE_TO_LABEL: Record<string, string> = Object.fromEntries(TRADES.map((t) => [t.value, t.label]));

function draftSpecFields(brief: QuoteBrief, input: Record<string, unknown>): AiOutput<"draftSpec"> {
  const requested = input.tradeType ? sanitiseUserText(String(input.tradeType), 120) : undefined;
  const templateKey = resolveTemplateKey(requested, brief.description ?? "");
  const template = SPEC_TEMPLATES[templateKey] ?? SPEC_TEMPLATES.general;
  return {
    tradeType: TRADE_VALUE_TO_LABEL[templateKey] ?? requested ?? "General works",
    fields: template.map((f) => ({ ...f })),
  };
}

function resolveTemplateKey(requested: string | undefined, description: string): string {
  if (requested) {
    const direct = requested.toLowerCase().trim();
    if (direct in SPEC_TEMPLATES) return direct;
    // Map common free-text trades to a known template.
    const aliases: Array<[RegExp, string]> = [
      [/roof|gutter|felt|slate/i, "roofing"],
      [/electri|consumer unit|wiring|eicr/i, "electrical"],
      [/plumb|bathroom|kitchen|boiler|heating|radiator|tap|leak|shower/i, "plumbing"],
      [/paint|decorat|emulsion/i, "painting"],
      [/build|extend|brick|foundation|concrete|room/i, "building"],
      [/clean/i, "cleaning"],
      [/garden|landscap|fence|patio|deck|lawn|turf/i, "landscaping"],
      [/carpent|join|timber|door/i, "carpentry"],
      [/tile|grout/i, "tiling"],
    ];
    for (const [re, key] of aliases) {
      if (re.test(direct)) return key;
    }
  }
  // Fall back to description detection.
  const trade = detectTrades(description)[0];
  const fromTrade: Record<Trade, string> = {
    boiler: "plumbing",
    electrical: "electrical",
    plumbing: "plumbing",
    roof: "roofing",
    paint: "painting",
    build: "building",
    garden: "landscaping",
    general: "general",
  };
  return fromTrade[trade] ?? "general";
}

// ---------------------------------------------------------------------------
// Line-item suggestions
// ---------------------------------------------------------------------------

function suggestedLineItems(
  brief: QuoteBrief,
  instructions?: string,
): AiOutput<"suggestLineItems">["lineItems"] {
  const items: Array<{
    category: string;
    description: string;
    quantity: number;
    unit: string;
    unitCostPence?: number;
    labourHours?: number;
    labourRatePencePerHour?: number;
    note?: string;
    attributes?: Array<{ label: string; value: string }>;
  }> = [];

  if (brief.lineItems && brief.lineItems.length > 0) {
    return brief.lineItems.map((li) => ({
      category: li.category,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit || "no.",
      unitCostPence: li.unitCostPence ?? 0,
      note: "Existing item carried over for reference.",
    })) as never;
  }

  const trade = detectTrades(brief.description ?? "")[0];
  const note = noteFor(instructions);

  switch (trade) {
    case "boiler":
      items.push(
        labour("Remove old boiler and associated pipework", 4),
        labour("Install new combi boiler, flue and condensate run", 8),
        material("Combi boiler (A-rated) and installation kit", MONEY.boiler),
        material("Magnetic filter", MONEY.magneticFilter),
        material("System flush chemical and inhibitor", 6_500),
        material("Old boiler uplift and disposal", 6_000, "DISPOSAL"),
      );
      break;
    case "electrical":
      items.push(
        labour("Electrical installation labour", 6),
        material("Consumer unit upgrade (if required)", MONEY.consumerUnit),
        { ...material("Sockets, switches and cable as required", MONEY.socketsEach), attributes: [{ label: "Points", value: "Per point — adjust to the spec sheet" }] },
        { ...material("Testing, certification and notification", 12_000, "OTHER"), attributes: [{ label: "Standard", value: "BS 7671 (18th edition)" }] },
      );
      break;
    case "plumbing":
      items.push(
        labour("Plumbing installation labour", 6),
        material("Sanitary ware, fittings and pipework", 85_000),
        material("Old fittings removal and disposal", 5_000, "DISPOSAL"),
      );
      break;
    case "roof":
      items.push(
        labour("Roofing labour", 8),
        material("Roofing materials (tiles, felt, battens)", 90_000),
        material("Skip hire and waste disposal", 22_000, "DISPOSAL"),
      );
      break;
    case "paint":
      items.push(
        labour("Preparation and decoration labour", 8),
        material("Paint, primer and sundries", 14_000),
      );
      break;
    case "build":
      items.push(
        labour("Building labour", 16),
        material("Building materials (bricks, mortar, timber)", 120_000),
        material("Site clearance and skip", 25_000, "DISPOSAL"),
      );
      break;
    default:
      items.push(
        labour("Works labour", 8),
        material("Materials and sundries", 50_000),
        material("Waste removal and disposal", 5_000, "DISPOSAL"),
      );
  }

  return items.map((it) => ({ ...it, note: it.note ?? note })) as never;
}

function labour(description: string, hours: number) {
  return {
    category: "LABOUR",
    description,
    quantity: hours,
    unit: "hrs",
    labourHours: hours,
    labourRatePencePerHour: MONEY.hourlyRatePence,
  };
}

function material(description: string, unitCostPence: number, category = "MATERIAL") {
  return { category, description, quantity: 1, unit: "no.", unitCostPence };
}

function generateQuote(
  title: string,
  description: string,
  brief: QuoteBrief,
  instructions?: string,
): AiOutput<"generateQuote"> {
  return {
    title,
    description: appendInstruction(description, instructions),
    lineItems: suggestedLineItems(brief, instructions),
  };
}

// ---------------------------------------------------------------------------
// Description / scope / schedule / method / risk
// ---------------------------------------------------------------------------

function improveDescription(description: string, instructions?: string): AiOutput<"improveDescription"> {
  const note = instructions ? `Account for: ${instructions}. ` : "";
  return {
    description: `${description.trim()}. ${note}All works to be carried out to the current UK Building Regulations and relevant British Standards, with certification provided on completion.`,
    suggestedEdits: [
      "Added a professional closing line covering compliance and certification.",
      ...(instructions ? [`Included your instruction: ${instructions}`] : []),
    ],
  };
}

function draftScope(
  title: string,
  description: string,
  brief: QuoteBrief,
  instructions?: string,
): AiOutput<"draftScope"> {
  const site = brief.siteAddress ? ` at ${brief.siteAddress}` : "";
  const client = brief.clientName ? ` for ${brief.clientName}` : "";
  return {
    scopeOfWork: `Supply and complete all labour, materials, plant and equipment required to ${title.toLowerCase()}${site}${client}.\n\n${appendInstruction(description, instructions)}\n\nIncludes: preparation and protection of the work area, making good, and leaving the property clean and tidy on completion.`,
    assumptions: [
      "Access to the property is available during the agreed working hours.",
      "Adequate parking is available within reasonable distance of the site.",
      "Any existing services (gas, water, electrics) are operational unless noted.",
      ...(brief.lineItems && brief.lineItems.length > 0
        ? [`Existing line items and quantities are correct: ${brief.lineItems.map((li) => li.description).slice(0, 3).join(", ")}${brief.lineItems.length > 3 ? "…" : ""}.`]
        : []),
      ...(instructions ? [`Your instruction has been noted: ${instructions}.`] : []),
    ],
    exclusions: [
      "Structural alterations unless separately quoted.",
      "Works not described in the quotation scope.",
      "Pre-existing defects, unless causing a direct obstruction to the works.",
      "Expediting or upgrade fees, planning fees, or building control fees.",
      "Removal of hazardous materials (e.g. asbestos) unless separately quoted.",
    ],
  };
}

function draftSchedule(
  title: string,
  description: string,
  instructions?: string,
): AiOutput<"draftSchedule"> {
  return {
    phases: [
      { name: "Site preparation", description: `Protect the work area, isolate services as needed, and prepare for the ${title.toLowerCase()}.` },
      { name: "Main works", description: appendInstruction(description, instructions) },
      { name: "Testing & handover", description: "Carry out testing, demonstrate the completed works, and provide all certificates and documentation." },
      { name: "Making good", description: "Leave the property clean and tidy, removing all waste and packaging." },
    ],
  };
}

function draftMethodStatement(
  title: string,
  description: string,
  instructions?: string,
): AiOutput<"draftMethodStatement"> {
  return {
    sections: [
      { heading: "Scope", body: `This method statement covers ${title.toLowerCase()}.\n\n${appendInstruction(description, instructions)}` },
      { heading: "Sequence of works", body: "1. Isolate and make safe all relevant services.\n2. Carry out the works in line with the agreed programme.\n3. Test and commission.\n4. Hand over with certification and a clear demonstration of operation." },
      { heading: "Waste management", body: "All waste is segregated and removed from site. Hazardous materials are identified, labelled and disposed of via licensed carriers." },
      { heading: "Health & safety", body: "A site-specific risk assessment is prepared before works begin. All operatives hold relevant CSCS/Gas Safe/Part P registrations as applicable." },
    ],
  };
}

function draftRiskAssessment(primary: Trade): AiOutput<"draftRiskAssessment"> {
  const common: Array<{ hazard: string; whoMightBeHarmed: string; likelihood: "LOW" | "MEDIUM" | "HIGH"; severity: "LOW" | "MEDIUM" | "HIGH"; controls: string }> = [
    { hazard: "Slips, trips and falls", whoMightBeHarmed: "Operatives, customer, visitors", likelihood: "MEDIUM", severity: "MEDIUM", controls: "Keep walkways clear, use signage, tidy as you go, wear suitable footwear." },
    { hazard: "Manual handling", whoMightBeHarmed: "Operatives", likelihood: "MEDIUM", severity: "MEDIUM", controls: "Assess each lift, use team lifting or trolleys for heavy items, take regular breaks." },
    { hazard: "Electricity (portable tools)", whoMightBeHarmed: "Operatives", likelihood: "MEDIUM", severity: "HIGH", controls: "Use PAT-tested equipment, RCD-protected supplies, inspect cables before use." },
    { hazard: "Dust and airborne debris", whoMightBeHarmed: "Operatives, customer", likelihood: "MEDIUM", severity: "LOW", controls: "Use extraction, damp-down where possible, wear appropriate respiratory protection, seal doorways." },
    { hazard: "Working at height", whoMightBeHarmed: "Operatives", likelihood: "MEDIUM", severity: "HIGH", controls: "Use ladders for short-duration work only, or scaffolding/access towers; inspect equipment before use." },
  ];

  if (primary === "boiler") {
    common.push(
      { hazard: "Gas — leakage / combustion products", whoMightBeHarmed: "Operatives, occupier", likelihood: "MEDIUM", severity: "HIGH", controls: "Gas Safe registered engineer, commission and test to manufacturer spec, verify flue and combustion before handover, fit a CO alarm where required." },
      { hazard: "Scalding (hot water / pipework)", whoMightBeHarmed: "Operatives, occupier", likelihood: "MEDIUM", severity: "MEDIUM", controls: "Isolate and drain system, allow to cool, tag hot surfaces, fit thermostatic mixing valves where appropriate." },
    );
  }
  if (primary === "electrical") {
    common.push(
      { hazard: "Live conductors", whoMightBeHarmed: "Operatives", likelihood: "MEDIUM", severity: "HIGH", controls: "Isolate and prove dead before work, lock off, test before re-energising, use insulated tools." },
    );
  }
  if (primary === "roof") {
    common.push(
      { hazard: "Falling from height", whoMightBeHarmed: "Operatives", likelihood: "HIGH", severity: "HIGH", controls: "Edge protection, harness and anchor points, or safe working platform; never work in poor weather." },
      { hazard: "Fragile surfaces", whoMightBeHarmed: "Operatives", likelihood: "HIGH", severity: "HIGH", controls: "Identify fragile areas, use crawl boards, signage, and a spotter." },
    );
  }

  return { hazards: common };
}

function appendInstruction(text: string, instructions?: string): string {
  return instructions ? `${text}\n\nAdditional instruction to reflect: ${instructions}` : text;
}

// ---------------------------------------------------------------------------
// Invoicing actions (offline starter)
// ---------------------------------------------------------------------------

function draftInvoice(title: string, brief: QuoteBrief, input: Record<string, unknown>): AiOutput<"draftInvoice"> {
  const lineItems = (brief.lineItems ?? []).map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unit: li.unit || "no.",
    unitCostPence: li.unitCostPence ?? undefined,
    labourHours: undefined as number | undefined,
    labourRatePencePerHour: undefined as number | undefined,
    vatRateBp: typeof input.vatRateBp === "number" ? input.vatRateBp : 2000,
    note: "Drafted from the accepted quotation — check quantities and rates before sending.",
  }));
  return {
    title: input.title ? sanitiseUserText(String(input.title), 200) : `${title} — invoice`,
    lineItems,
  };
}

function draftChaser(input: Record<string, unknown>): AiOutput<"draftChaser"> {
  const invoiceNumber = sanitiseUserText(String(input.invoiceNumber ?? ""), 60);
  const clientName = sanitiseUserText(String(input.clientName ?? "there"), 120);
  const businessName = sanitiseUserText(String(input.businessName ?? "our team"), 120);
  const amount = typeof input.outstandingPence === "number" ? formatPenceAsGBP(input.outstandingPence) : null;
  const daysLate = typeof input.daysLate === "number" ? Math.max(Number(input.daysLate), 0) : 0;
  const isBusiness = input.clientIsBusiness === true;
  const urgency = (input.urgency === "SECOND" || input.urgency === "FINAL" ? input.urgency : "REMINDER") as "REMINDER" | "SECOND" | "FINAL";

  const interestClause = isBusiness
    ? `\n\nPlease note that under the Late Payment of Commercial Debts (Interest) Act 1998 we are entitled to claim statutory interest (Bank of England base rate plus 8%) and a fixed compensation sum on overdue amounts.`
    : "";

  const contact = [
    input.businessPhone ? sanitiseUserText(String(input.businessPhone), 60) : null,
    input.businessEmail ? sanitiseUserText(String(input.businessEmail), 200) : null,
  ].filter(Boolean);
  const signOff = `Kind regards,\n${businessName}${contact.length ? `\n${contact.join(" · ")}` : ""}`;

  let message: string;
  if (urgency === "FINAL" || daysLate >= 21) {
    message = `Dear ${clientName},\n\nWe still haven't received payment for invoice ${invoiceNumber}${amount ? ` (${amount})` : ""}, which is now significantly overdue. This is the final reminder before we take further action${isBusiness ? interestClause : ""}.\n\nIf payment has already been sent, please ignore this email and accept our thanks. Otherwise, please arrange payment today or contact us to discuss a payment plan.\n\n${signOff}`;
  } else if (urgency === "SECOND" || daysLate >= 14) {
    message = `Dear ${clientName},\n\nWe're writing to remind you that invoice ${invoiceNumber}${amount ? ` (${amount})` : ""} remains outstanding. We'd be grateful if you could arrange payment at your earliest convenience${isBusiness ? interestClause : ""}.\n\nIf you have any questions about the invoice, please don't hesitate to get in touch.\n\n${signOff}`;
  } else {
    message = `Dear ${clientName},\n\nA quick reminder that invoice ${invoiceNumber}${amount ? ` for ${amount}` : ""} is now due for payment. If you've already sent payment, please ignore this message.\n\nThank you for your business.\n\n${signOff}`;
  }

  return {
    subject: urgency === "FINAL" || daysLate >= 21 ? `Final reminder: invoice ${invoiceNumber}` : urgency === "SECOND" || daysLate >= 14 ? `Reminder: invoice ${invoiceNumber}` : `Invoice ${invoiceNumber} — payment reminder`,
    message,
    urgency,
  };
}

// ---------------------------------------------------------------------------
// Checklist drafts (offline starter)
// ---------------------------------------------------------------------------

/** Trade-flavoured checklist bases (pre-start → on-site → completion). */
const CHECKLIST_BASES: Record<Trade, string[]> = {
  boiler: [
    "Survey system, record model/serial and condition of existing pipework",
    "Isolate gas and power; flush and drain system",
    "Remove old boiler, flue and obsolete controls",
    "Install new boiler, flue and condensate to manufacturer instructions",
    "Flush system, fit magnetic filter and add inhibitor",
    "Commission and test; record benchmark and gas safe notification",
    "Complete Building Regulations notification where required",
    "Demonstrate controls to the customer and hand over documentation",
  ],
  electrical: [
    "Isolate supply and prove dead at the consumer unit",
    "Survey existing installation and note any defects",
    "Install / alter circuits and accessories to BS 7671",
    "Install and label the consumer unit (if in scope)",
    "Test and inspect: continuity, insulation resistance, polarity, earth loop, RCD",
    "Complete and issue the EIC / minor works certificate",
    "Notify Building Control (Part P) where required",
    "Hand over certificates and demonstrate operation",
  ],
  plumbing: [
    "Shut off and isolate water supply; drain down as required",
    "Protect floors, furniture and access routes",
    "First fix: pipework, valves and connections",
    "Pressure test and record results",
    "Second fix: fittings, sanitaryware and connections",
    "Commission and check for leaks under full flow",
    "Making good: plaster / sealant as required",
    "Leave site clean and tidy; hand over to customer",
  ],
  roof: [
    "Confirm access and scaffold / ladder arrangement",
    "Strip existing roof covering and inspect structure",
    "Replace any damaged battens or felt",
    "Tile / slate to match existing; cut and fit around fittings",
    "Leadwork to abutments, valleys and flashings",
    "Clear gutters and downpipes; check flow",
    "Remove all waste and leave site tidy",
    "Photograph completed work for the job record",
  ],
  paint: [
    "Protect furniture, floors and fittings with dust sheets",
    "Prepare surfaces: fill, sand and caulk as required",
    "Apply primer / mist coat where needed",
    "Apply two coats of finish to walls and ceilings",
    "Cut in edges and apply finish to woodwork",
    "Remove masking, clean edges and touch up defects",
    "Remove protection and leave property clean and tidy",
    "Walk through with the customer for snagging",
  ],
  build: [
    "Survey and set out; confirm dimensions with the customer",
    "Strip out and remove waste to skip",
    "Groundworks / foundations (if in scope)",
    "Structural works: walls, lintels, beams",
    "First fix services: electrical and plumbing routes",
    "Plasterboard and skim; make good openings",
    "Second fix and finishes",
    "Snagging, completion certificate and site handover",
  ],
  garden: [
    "Clear the site: waste, old materials and greenery",
    "Set out levels and boundaries with the customer",
    "Groundworks: dig, level and prepare base",
    "Install features (patio, fence, deck, shed) per the quote",
    "Check drainage falls and run-off",
    "Turf, planting and top dressing (if in scope)",
    "Clear all waste; leave the garden tidy",
    "Walk through with the customer",
  ],
  general: [
    "Confirm scope, access and working hours with the customer",
    "Survey site and note any constraints or defects",
    "Prepare and protect the work area",
    "Carry out the works to the agreed specification",
    "Quality check against the quotation scope",
    "Walk through with the customer and record any snags",
    "Leave the site clean and tidy; remove all waste",
    "Photograph completed work for the job record",
  ],
};

function draftChecklist(
  brief: QuoteBrief,
  title: string,
  description: string,
): AiOutput<"generateChecklist"> {
  const trades = detectTrades(`${brief.title ?? ""} ${description ?? ""}`);
  const primary = trades[0];
  const base = CHECKLIST_BASES[primary] ?? CHECKLIST_BASES.general;

  const items: Array<{ title: string; description?: string | null }> = [];
  const seen = new Set<string>();
  const push = (t: string) => {
    const key = t.toLowerCase();
    if (seen.has(key) || items.length >= 50) return;
    seen.add(key);
    items.push({ title: t });
  };

  for (const t of base) push(t);
  for (const li of brief.lineItems ?? []) {
    const d = li.description?.trim();
    if (d) push(`Complete: ${d}`);
  }

  const tradeLabel: Record<Trade, string> = {
    boiler: "Heating",
    electrical: "Electrical",
    plumbing: "Plumbing",
    roof: "Roofing",
    paint: "Decoration",
    build: "Building",
    garden: "Garden",
    general: "",
  };
  const name = tradeLabel[primary] ? `${tradeLabel[primary]} checklist` : title.trim() || "Job checklist";
  return { name: name.slice(0, 120), items };
}

function summarizeReceivables(input: Record<string, unknown>): AiOutput<"summarizeReceivables"> {
  const outstanding = typeof input.outstandingPence === "number" ? formatPenceAsGBP(input.outstandingPence) : null;
  const overdueCount = typeof input.overdueCount === "number" ? Number(input.overdueCount) : 0;
  const overduePence = typeof input.overduePence === "number" ? formatPenceAsGBP(input.overduePence) : null;
  const overdue = Array.isArray(input.overdueInvoices) ? (input.overdueInvoices as Array<{ invoiceNumber?: unknown; outstandingPence?: unknown; daysLate?: unknown }>).slice(0, 5) : [];

  const overdueLines =
    overdue.length > 0
      ? `\nOldest or largest overdue invoices:\n${overdue
          .map((o) => `- ${String(o.invoiceNumber ?? "")}: ${typeof o.outstandingPence === "number" ? formatPenceAsGBP(o.outstandingPence) : "—"}${typeof o.daysLate === "number" ? ` (${o.daysLate} days late)` : ""}`)
          .join("\n")}`
      : "";

  const lead = overdueCount > 0
    ? `You have ${overdueCount} overdue invoice${overdueCount === 1 ? "" : "s"}${overduePence ? ` totalling ${overduePence}` : ""}.`
    : `You have no overdue invoices.`;
  const action =
    overdueCount > 0
      ? `Prioritise chasing the largest, oldest balances first — payment reminders can be drafted with the AI billing assistant.`
      : `All receivables are currently within their payment terms.`;

  return {
    summary: `${lead}${outstanding ? ` Total outstanding (including within-term): ${outstanding}.` : ""} ${action}${overdueLines}`,
  };
}
