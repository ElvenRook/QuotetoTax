import { describe, expect, it } from "vitest";
import {
  MAX_CHECKLIST_NAME,
  MAX_CHECKLIST_TEMPLATES,
  MAX_TEMPLATE_ITEMS,
  SNAG_TEMPLATE,
  checklistTemplateById,
  matchTemplatesForTrade,
  newTemplateId,
  normalizeChecklistTemplates,
  parseChecklistTemplates,
} from "@/lib/checklist-templates";

describe("SNAG_TEMPLATE", () => {
  it("is a ready-to-use snag list with the photo step", () => {
    expect(SNAG_TEMPLATE.id).toBe("snag");
    expect(SNAG_TEMPLATE.tradeType).toBeNull();
    expect(SNAG_TEMPLATE.items.length).toBeGreaterThan(5);
    expect(SNAG_TEMPLATE.items.some((i) => /photograph/i.test(i.title))).toBe(true);
  });
});

describe("newTemplateId", () => {
  it("produces a bounded, prefixed id", () => {
    const id = newTemplateId();
    expect(id.startsWith("tmpl_")).toBe(true);
    expect(id.length).toBeLessThanOrEqual(64);
    expect(newTemplateId()).not.toBe(id);
  });
});

describe("normalizeChecklistTemplates", () => {
  it("returns [] for non-arrays and junk entries", () => {
    expect(normalizeChecklistTemplates(undefined)).toEqual([]);
    expect(normalizeChecklistTemplates("nope")).toEqual([]);
    expect(normalizeChecklistTemplates([null, 42, "x", [], { name: "  " }])).toEqual([]);
  });

  it("trims names/items and defaults missing tradeType to null", () => {
    const [t] = normalizeChecklistTemplates([
      { id: "a", name: "  Boiler service  ", items: [{ title: " Survey ", description: "  note  " }, { title: "" }] },
    ]);
    expect(t).toEqual({
      id: "a",
      name: "Boiler service",
      tradeType: null,
      items: [{ title: "Survey", description: "note" }],
    });
  });

  it("generates an id when missing and caps names at the limit", () => {
    const [t] = normalizeChecklistTemplates([{ name: "x".repeat(500), items: [] }]);
    expect(t!.id.startsWith("tmpl_")).toBe(true);
    expect(t!.name).toHaveLength(MAX_CHECKLIST_NAME);
  });

  it("enforces the template and item caps", () => {
    const manyTemplates = Array.from({ length: MAX_CHECKLIST_TEMPLATES + 5 }, (_, i) => ({
      name: `T${i}`,
      items: [{ title: "a" }],
    }));
    expect(normalizeChecklistTemplates(manyTemplates)).toHaveLength(MAX_CHECKLIST_TEMPLATES);

    const manyItems = Array.from({ length: MAX_TEMPLATE_ITEMS + 10 }, (_, i) => ({ title: `I${i}` }));
    const [t] = normalizeChecklistTemplates([{ name: "Big", items: manyItems }]);
    expect(t!.items).toHaveLength(MAX_TEMPLATE_ITEMS);
  });
});

describe("parseChecklistTemplates", () => {
  it("parses a valid JSON blob", () => {
    const json = JSON.stringify([{ id: "a", name: "Wiring", tradeType: "electrical", items: [{ title: "Isolate" }] }]);
    const [t] = parseChecklistTemplates(json);
    expect(t?.tradeType).toBe("electrical");
  });

  it("returns [] for absent or invalid JSON", () => {
    expect(parseChecklistTemplates(null)).toEqual([]);
    expect(parseChecklistTemplates(undefined)).toEqual([]);
    expect(parseChecklistTemplates("{not json")).toEqual([]);
  });
});

describe("checklistTemplateById", () => {
  const templates = normalizeChecklistTemplates([{ id: "a", name: "A", items: [] }]);

  it("finds a template by id", () => {
    expect(checklistTemplateById(templates, "a")?.name).toBe("A");
  });

  it("returns null when missing", () => {
    expect(checklistTemplateById(templates, "nope")).toBeNull();
  });
});

describe("matchTemplatesForTrade", () => {
  const templates = normalizeChecklistTemplates([
    { id: "z", name: "Zebra", tradeType: "electrical", items: [] },
    { id: "b", name: "Brick", tradeType: null, items: [] },
    { id: "e", name: "EICR", tradeType: "electrical", items: [] },
    { id: "r", name: "Roof", tradeType: "roofing", items: [] },
  ]);

  it("ranks matching trade first, then unfiltered, then others — alphabetical within bands", () => {
    const ranked = matchTemplatesForTrade(templates, "electrical");
    expect(ranked.map((t) => t.id)).toEqual(["e", "z", "b", "r"]);
  });

  it("ranks unfiltered first when the job has no trade", () => {
    const ranked = matchTemplatesForTrade(templates, null);
    expect(ranked[0]!.id).toBe("b");
  });

  it("does not mutate the input array", () => {
    const input = [...templates];
    matchTemplatesForTrade(input, "roofing");
    expect(input).toEqual(templates);
  });
});
