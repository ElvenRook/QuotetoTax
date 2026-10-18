import { describe, expect, it, vi } from "vitest";
import { runOfflineAction } from "@/server/ai/offline";
import { AI_SCHEMAS, type AiAction } from "@/server/ai/schemas";

vi.mock("@/server/db", () => ({
  db: { aiGeneration: { create: vi.fn() } },
}));

vi.mock("@/lib/env", () => ({
  env: { aiApiKey: "", aiBaseUrl: "https://example.com/v1", aiModel: "offline-starter" },
  isAiConfigured: () => false,
}));

const boilerBrief = {
  title: "Boiler replacement",
  description: "Replace an old combi boiler with a new A-rated combi, fit a magnetic filter and flush the system.",
  siteAddress: "12 High Street, Leeds",
  clientName: "Jane Smith",
};

describe("offline AI — keyless starter generator", () => {
  const actions: AiAction[] = [
    "generateQuote",
    "suggestLineItems",
    "improveDescription",
    "draftScope",
    "draftSchedule",
    "draftMethodStatement",
    "draftRiskAssessment",
    "draftSpec",
  ];

  it("produces valid, schema-conforming output for every action", () => {
    for (const action of actions) {
      const { output, raw } = runOfflineAction(action, boilerBrief, {});
      const check = AI_SCHEMAS[action].safeParse(output);
      expect(check.success, `${action} should match its schema`).toBe(true);
      expect(typeof raw).toBe("string");
      expect(JSON.parse(raw)).toEqual(output);
    }
  });

  it("builds a full generateQuote suggestion with line items", () => {
    const { output } = runOfflineAction("generateQuote", boilerBrief, {});
    const quote = output as { title: string; description: string; lineItems: Array<{ category: string }> };
    expect(quote.title).toBe("Boiler replacement");
    expect(quote.lineItems.length).toBeGreaterThan(0);
    expect(quote.lineItems.some((li) => li.category === "LABOUR")).toBe(true);
    expect(quote.description).toContain("magnetic filter");
  });

  it("derives line-item categories from the trade described", () => {
    const { output } = runOfflineAction("suggestLineItems", boilerBrief, {});
    const items = (output as { lineItems: Array<{ category: string }> }).lineItems;
    expect(items.some((li) => li.category === "MATERIAL")).toBe(true);
  });

  it("drafts an HSE-style risk assessment for a boiler job", () => {
    const { output } = runOfflineAction("draftRiskAssessment", boilerBrief, {});
    const ra = output as { hazards: Array<{ hazard: string; controls: string }> };
    expect(ra.hazards.length).toBeGreaterThan(0);
    expect(ra.hazards.some((h) => /gas|combustion/i.test(h.hazard))).toBe(true);
    expect(ra.hazards.every((h) => h.controls.length > 0)).toBe(true);
  });

  it("includes a scope with assumptions and exclusions", () => {
    const { output } = runOfflineAction("draftScope", boilerBrief, {});
    const scope = output as { scopeOfWork: string; assumptions: string[]; exclusions: string[] };
    expect(scope.scopeOfWork).toContain("boiler");
    expect(scope.assumptions.length).toBeGreaterThan(0);
    expect(scope.exclusions.length).toBeGreaterThan(0);
  });

  it("honours the client and site from the brief", () => {
    const { output } = runOfflineAction("draftScope", boilerBrief, {});
    const scope = output as { scopeOfWork: string };
    expect(scope.scopeOfWork).toContain("Jane Smith");
    expect(scope.scopeOfWork).toContain("12 High Street");
  });

  it("echoes user instructions into the output", () => {
    const { output } = runOfflineAction("draftSchedule", boilerBrief, { instructions: "Work evenings only" });
    const sched = output as { phases: Array<{ description: string }> };
    expect(sched.phases.some((p) => p.description.includes("Work evenings only"))).toBe(true);
  });

  it("falls back to generic content when the brief is empty", () => {
    const { output } = runOfflineAction("suggestLineItems", {}, {});
    const items = (output as { lineItems: unknown[] }).lineItems;
    expect(items.length).toBeGreaterThan(0);
  });

  it("drafts a trade-specific spec sheet for roofing", () => {
    const { output } = runOfflineAction("draftSpec", boilerBrief, { tradeType: "roofing" });
    const spec = output as { tradeType: string; fields: Array<{ key: string; label: string; type: string; unit?: string }> };
    expect(spec.tradeType).toBe("Roofing & guttering");
    expect(spec.fields.length).toBeGreaterThan(0);
    const area = spec.fields.find((f) => f.key === "roofAreaM2");
    expect(area).toBeDefined();
    expect(area?.unit).toBe("m²");
    expect(spec.fields.every((f) => ["number", "text", "select", "boolean"].includes(f.type))).toBe(true);
  });

  it("drafts a spec sheet for cleaning with rooms/frequency/labour", () => {
    const { output } = runOfflineAction("draftSpec", {}, { tradeType: "cleaning" });
    const spec = output as { fields: Array<{ key: string }> };
    const keys = spec.fields.map((f) => f.key);
    expect(keys).toContain("rooms");
    expect(keys).toContain("frequency");
    expect(keys).toContain("labourHours");
  });

  it("resolves a free-text custom trade to a known template", () => {
    const { output } = runOfflineAction("draftSpec", {}, { tradeType: "New garden fence" });
    const spec = output as { fields: Array<{ key: string }> };
    expect(spec.fields.some((f) => f.key === "areaM2")).toBe(true);
  });

  it("attaches attributes to suggested electrical line items", () => {
    const { output } = runOfflineAction("suggestLineItems", { description: "Rewire the kitchen with new sockets and an EICR certificate." }, {});
    const items = (output as { lineItems: Array<{ attributes?: Array<{ label: string; value: string }> }> }).lineItems;
    const withAttrs = items.filter((li) => li.attributes && li.attributes.length > 0);
    expect(withAttrs.length).toBeGreaterThan(0);
    expect(withAttrs[0].attributes?.[0].label).toBeTruthy();
  });
});

describe("offline AI — generateChecklist", () => {
  it("produces a schema-valid trade-flavoured checklist draft", () => {
    const { output, raw } = runOfflineAction("generateChecklist", boilerBrief, {});
    expect(AI_SCHEMAS.generateChecklist.safeParse(output).success).toBe(true);
    expect(typeof raw).toBe("string");

    const draft = output as { name: string; items: Array<{ title: string }> };
    expect(draft.name).toBe("Heating checklist");
    expect(draft.items.length).toBeGreaterThan(0);
    expect(draft.items.some((i) => /gas safe|commission/i.test(i.title))).toBe(true);
    expect(draft.items.every((i) => i.title.trim().length > 0)).toBe(true);
  });

  it("appends confirmed line items from the brief and caps the list at 50", () => {
    const lineItems = Array.from({ length: 60 }, (_, i) => ({
      description: `Scope item ${i}`,
      category: "LABOUR",
      quantity: 1,
      unit: "no.",
      unitCostPence: null,
    }));
    const { output } = runOfflineAction("generateChecklist", { ...boilerBrief, lineItems }, {});
    const draft = output as { items: Array<{ title: string }> };
    expect(draft.items).toHaveLength(50);
    expect(draft.items.some((i) => i.title.startsWith("Complete: Scope item"))).toBe(true);
  });

  it("drafts electrical content for an electrical brief", () => {
    const { output } = runOfflineAction("generateChecklist", { description: "Consumer unit replacement and EICR testing." }, {});
    const draft = output as { name: string; items: Array<{ title: string }> };
    expect(draft.name).toBe("Electrical checklist");
    expect(draft.items.some((i) => /BS 7671|EIC/i.test(i.title))).toBe(true);
  });

  it("falls back to a general checklist for an empty brief", () => {
    const { output } = runOfflineAction("generateChecklist", {}, {});
    expect(AI_SCHEMAS.generateChecklist.safeParse(output).success).toBe(true);
    const draft = output as { items: Array<{ title: string }> };
    expect(draft.items.length).toBeGreaterThan(0);
  });
});
