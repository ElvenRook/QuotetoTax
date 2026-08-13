import { AI_SCHEMAS, type AiAction, type AiOutput } from "@/server/ai/schemas";
import { sanitiseUserText, AiValidationError, type QuoteBrief } from "@/server/ai/service";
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
        material("Sockets, switches and cable as required", MONEY.socketsEach),
        material("Testing, certification and notification", 12_000, "OTHER"),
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
