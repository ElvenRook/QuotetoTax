// PM-2 checklist templates — reusable per-business job checklists.
// Shared by client (settings editor, job checklist picker) and server
// (validators, DAO spawn). No I/O, no Prisma, no server-only imports.

export interface ChecklistTemplateItem {
  title: string;
  description?: string | null;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  /** Trade slug from TRADES in @/lib/spec (e.g. "electrical"), or null = any trade. */
  tradeType?: string | null;
  items: ChecklistTemplateItem[];
}

export const MAX_CHECKLIST_TEMPLATES = 50;
export const MAX_TEMPLATE_ITEMS = 100;
export const MAX_CHECKLIST_NAME = 120;

/**
 * Built-in snag/punch list — the trades' everyday checklist, available with
 * zero setup. Shipped as a code constant (not settings data) so it is always
 * present and never orphaned by a bad settings write.
 */
export const SNAG_TEMPLATE: ChecklistTemplate = {
  id: "snag",
  name: "Snag list",
  tradeType: null,
  items: [
    { title: "Walk the site with the client and agree defect list" },
    { title: "Photograph each defect for the record" },
    { title: "Check walls, ceilings and woodwork for damage or missed finish" },
    { title: "Test all sockets, switches, lights and isolators" },
    { title: "Check doors, drawers and joinery operate correctly" },
    { title: "Inspect sealant, grout and tiling for gaps or cracks" },
    { title: "Confirm all plumbing joints are dry and secure" },
    { title: "Snag completion dates agreed with the client" },
    { title: "Site cleaned and all rubbish removed" },
  ],
};

/** Stable-ish id for new templates (no cuid dependency in the browser). */
export function newTemplateId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `tmpl_${rand}`;
}

/**
 * Normalise untrusted parsed JSON into a bounded, trimmed template list.
 * Drops empty entries, enforces house caps, never throws.
 */
export function normalizeChecklistTemplates(value: unknown): ChecklistTemplate[] {
  if (!Array.isArray(value)) return [];
  const out: ChecklistTemplate[] = [];
  for (const raw of value) {
    if (out.length >= MAX_CHECKLIST_TEMPLATES) break;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const t = raw as Record<string, unknown>;
    const name = typeof t.name === "string" ? t.name.trim().slice(0, MAX_CHECKLIST_NAME) : "";
    if (!name) continue;
    const id =
      typeof t.id === "string" && t.id.trim() ? t.id.trim().slice(0, 64) : newTemplateId();
    const tradeType =
      typeof t.tradeType === "string" && t.tradeType.trim() ? t.tradeType.trim().slice(0, 120) : null;
    const items: ChecklistTemplateItem[] = [];
    if (Array.isArray(t.items)) {
      for (const rawItem of t.items) {
        if (items.length >= MAX_TEMPLATE_ITEMS) break;
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) continue;
        const it = rawItem as Record<string, unknown>;
        const title = typeof it.title === "string" ? it.title.trim().slice(0, 200) : "";
        if (!title) continue;
        const description =
          typeof it.description === "string" && it.description.trim()
            ? it.description.trim().slice(0, 1000)
            : null;
        items.push(description ? { title, description } : { title });
      }
    }
    out.push({ id, name, tradeType, items });
  }
  return out;
}

/** Parse the settings JSON blob; invalid/absent data yields []. */
export function parseChecklistTemplates(json: string | null | undefined): ChecklistTemplate[] {
  if (!json) return [];
  try {
    return normalizeChecklistTemplates(JSON.parse(json));
  } catch {
    return [];
  }
}

export function checklistTemplateById(
  templates: readonly ChecklistTemplate[],
  id: string,
): ChecklistTemplate | null {
  return templates.find((t) => t.id === id) ?? null;
}

/**
 * Sort templates for a job's trade: matching trade first, then unfiltered
 * (tradeType null), then other trades; alphabetical within each band.
 */
export function matchTemplatesForTrade(
  templates: readonly ChecklistTemplate[],
  tradeType: string | null | undefined,
): ChecklistTemplate[] {
  const trade = tradeType?.trim().toLowerCase() ?? "";
  const rank = (t: ChecklistTemplate): number => {
    const tTrade = (t.tradeType ?? "").trim().toLowerCase();
    if (trade && tTrade === trade) return 0;
    if (!tTrade) return 1;
    return 2;
  };
  return [...templates].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    return a.name.localeCompare(b.name);
  });
}
