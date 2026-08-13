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
});
