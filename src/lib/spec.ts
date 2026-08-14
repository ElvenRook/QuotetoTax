/**
 * Dynamic, trade-specific spec fields.
 *
 * A quotation can carry a JSON "spec sheet" of fields (e.g. a roofer sees roof
 * area/pitch/tiles/scaffold/waste; a cleaner sees rooms/frequency/labour hours/
 * consumables). Fields are informational only — they never affect totals, which
 * is what keeps the engine trade-agnostic without hard-coding hundreds of
 * trade-specific columns. New trades need no schema or category changes.
 */

export type SpecFieldType = "number" | "text" | "select" | "boolean";

export interface SpecField {
  /** Stable identifier (e.g. "roofAreaM2"). */
  key: string;
  /** Human-readable label shown to the user and on the PDF. */
  label: string;
  type: SpecFieldType;
  /** Optional unit suffix (e.g. "m²", "hrs", "°"). */
  unit?: string;
  /** Current value. Booleans are true/false, everything else is a string. */
  value?: string | number | boolean;
  /** Options for `select` fields. */
  options?: string[];
  /** Helper text / explanation. */
  hint?: string;
}

export interface SpecAttribute {
  label: string;
  value: string;
}

export const SPEC_FIELD_TYPES: SpecFieldType[] = ["number", "text", "select", "boolean"];

/** Curated common UK trades offered in the spec-sheet editor. Free to extend. */
export const TRADES = [
  { value: "roofing", label: "Roofing & guttering" },
  { value: "electrical", label: "Electrical" },
  { value: "plumbing", label: "Plumbing & heating" },
  { value: "painting", label: "Painting & decorating" },
  { value: "building", label: "Building & construction" },
  { value: "cleaning", label: "Cleaning" },
  { value: "landscaping", label: "Landscaping & gardening" },
  { value: "carpentry", label: "Carpentry & joinery" },
  { value: "tiling", label: "Tiling" },
  { value: "general", label: "General works" },
] as const;

export const TRADE_OTHER = "__other__";

export function tradeLabel(value: string | null | undefined): string {
  if (!value) return "";
  const hit = TRADES.find((t) => t.value === value);
  return hit ? hit.label : value;
}

/** Resolve a stored trade value (slug or label) back to its curated slug. */
export function tradeSlugOf(value: string | null | undefined): string {
  if (!value) return "";
  const byValue = TRADES.find((t) => t.value === value);
  if (byValue) return byValue.value;
  const byLabel = TRADES.find((t) => t.label.toLowerCase() === value.toLowerCase());
  return byLabel ? byLabel.value : value;
}

export function parseSpecFields(json: string | null | undefined): SpecField[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSpecField);
  } catch {
    return [];
  }
}

export function parseAttributes(json: string | null | undefined): SpecAttribute[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (a): a is SpecAttribute =>
          typeof a === "object" &&
          a !== null &&
          typeof (a as SpecAttribute).label === "string" &&
          typeof (a as SpecAttribute).value === "string",
      )
      .map((a) => ({ label: a.label, value: a.value }));
  } catch {
    return [];
  }
}

export function stringifySpecFields(fields: SpecField[]): string {
  return JSON.stringify(fields);
}

export function stringifyAttributes(attrs: SpecAttribute[]): string {
  return JSON.stringify(attrs);
}

export function isSpecField(v: unknown): v is SpecField {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== "string" || typeof o.label !== "string") return false;
  if (!SPEC_FIELD_TYPES.includes(o.type as SpecFieldType)) return false;
  return true;
}

export function newSpecField(index: number): SpecField {
  return {
    key: `field${index + 1}`,
    label: "",
    type: "number",
    unit: "",
  };
}

/** Normalise a field value to the shape expected by its type. */
export function normaliseFieldValue(field: SpecField, raw: string | number | boolean | undefined): string | number | boolean | undefined {
  if (field.type === "boolean") return raw === true || raw === "true";
  if (raw === undefined || raw === "") return undefined;
  if (field.type === "number") {
    const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[^\d.−-]/g, "").replace("−", "-"));
    if (Number.isFinite(n)) return n;
    return undefined;
  }
  return String(raw);
}