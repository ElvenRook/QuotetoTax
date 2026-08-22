import Papa from "papaparse";
import { clientSchema } from "@/lib/validators";
import type { z } from "zod";
import type { ClientInput } from "@/server/clients";

/**
 * CSV client import — parsing, header mapping and per-row validation.
 *
 * Pure and testable: the API route calls `buildImportPreview` + `validateClientRows`
 * for the dry run, then re-runs them on confirm (stateless, idempotent). The
 * browser never parses anything — the server is the only authority.
 */

export class CsvImportError extends Error {}

export const MAX_IMPORT_ROWS = 5_000;
// Aligned with the 1 MB client-side byte gate: a 1 MB UTF-8 file is at most
// 1,048,576 characters, so nothing that passes the client check can exceed this.
export const MAX_CSV_CHARS = 1024 * 1024;

export type ClientCsvField =
  | "name"
  | "companyName"
  | "email"
  | "phone"
  | "mobile"
  | "website"
  | "vatNumber"
  | "addressLine1"
  | "addressLine2"
  | "city"
  | "county"
  | "postcode"
  | "notes";

export const CLIENT_CSV_FIELDS: { value: ClientCsvField; label: string }[] = [
  { value: "name", label: "Client name (required)" },
  { value: "companyName", label: "Company name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "mobile", label: "Mobile (WhatsApp)" },
  { value: "website", label: "Website" },
  { value: "vatNumber", label: "VAT number" },
  { value: "addressLine1", label: "Address line 1" },
  { value: "addressLine2", label: "Address line 2" },
  { value: "city", label: "City" },
  { value: "county", label: "County" },
  { value: "postcode", label: "Postcode" },
  { value: "notes", label: "Notes" },
];

const FIELD_SYNONYMS: Record<ClientCsvField, string[]> = {
  name: ["name", "full name", "client", "client name", "customer", "customer name", "contact", "contact name"],
  companyName: ["company", "company name", "organisation", "organization", "business", "business name", "firm"],
  email: ["email", "email address", "e-mail", "e mail", "mail", "email addr"],
  phone: ["phone", "phone number", "telephone", "telephone number", "tel", "tel no", "landline", "contact number"],
  mobile: ["mobile", "mobile number", "cell", "cell phone", "mobile phone", "whatsapp", "whatsapp number", "mobile no", "mob"],
  website: ["website", "web", "web site", "website url", "web address", "website address", "url", "homepage", "site"],
  vatNumber: ["vat", "vat number", "vat no", "vat registration", "vat reg", "vat id", "tax number"],
  addressLine1: ["address", "address1", "address line 1", "address line1", "addr1", "street", "street address"],
  addressLine2: ["address2", "address line 2", "address line2", "addr2"],
  city: ["city", "town", "town city"],
  county: ["county", "state", "region", "province"],
  postcode: ["postcode", "post code", "postal code", "zip", "zip code"],
  notes: ["notes", "note", "comments", "comment", "remarks"],
};

/** Normalise a header for matching: lowercase, punctuation → spaces, collapse. */
export function normaliseHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function mapHeaderToField(header: string): ClientCsvField | null {
  const norm = normaliseHeader(header);
  if (!norm) return null;
  for (const [field, synonyms] of Object.entries(FIELD_SYNONYMS) as [ClientCsvField, string[]][]) {
    if (synonyms.includes(norm)) return field;
  }
  return null;
}

/** Parse raw CSV text into rows. Auto-detects delimiter (comma/tab/semicolon/pipe). */
export function parseCsvText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, "");
  const result = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: "greedy",
    transform: (v) => (v ?? "").trim(),
  });
  return result.data;
}

export interface ImportMappingEntry {
  header: string;
  field: ClientCsvField | null;
  /** Business-defined custom field this column is mapped to (id). */
  customFieldId?: string | null;
  /** Custom field to create on confirm (name). Values keyed `new:<name>` during validation. */
  newFieldName?: string | null;
}

export interface ImportPreview {
  headers: string[];
  mapping: ImportMappingEntry[];
  dataRows: string[][];
}

/** Treat row 1 as the header, auto-map columns, and enforce the size/row caps. */
export function buildImportPreview(text: string): ImportPreview {
  if (text.length > MAX_CSV_CHARS) {
    throw new CsvImportError("That file is too large — keep it under 1 MB.");
  }
  const rows = parseCsvText(text);
  if (rows.length === 0) throw new CsvImportError("The file is empty — no rows to import.");
  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new CsvImportError(
      `The file has ${dataRows.length} rows — the limit is ${MAX_IMPORT_ROWS}. Split it into smaller files.`,
    );
  }
  const headers = rows[0].map((h, i) => h || `Column ${i + 1}`);
  const mapping = headers.map((header) => ({ header, field: mapHeaderToField(header) }));
  return { headers, mapping, dataRows };
}

export interface RowError {
  rowNumber: number;
  reason: string;
}

/**
 * Validate every data row against clientSchema; row numbers count from `rowOffset`
 * (2 for CSV where row 1 is the header, 1 for line-per-field records). Standard-mapped
 * columns feed clientSchema; custom-mapped columns (customFieldId or newFieldName)
 * land in `customValues` (values capped at 4000 chars, trimmed).
 */
export function validateClientRows(
  dataRows: string[][],
  mapping: ImportMappingEntry[],
  rowOffset = 2,
): { validRows: ClientInput[]; errors: RowError[] } {
  const validRows: ClientInput[] = [];
  const errors: RowError[] = [];
  dataRows.forEach((cells, i) => {
    const record: Record<string, string> = {};
    const customValues: Record<string, string> = {};
    mapping.forEach((m, col) => {
      const value = (cells[col] ?? "").trim();
      if (m.field) record[m.field] = value;
      else if (m.customFieldId && value) customValues[m.customFieldId] = value.slice(0, 4000);
      else if (m.newFieldName && value) customValues[`new:${m.newFieldName}`] = value.slice(0, 4000);
    });
    const parsed = clientSchema.safeParse(record);
    if (parsed.success) {
      validRows.push(Object.keys(customValues).length > 0 ? { ...parsed.data, customValues } : parsed.data);
    } else {
      const issue = parsed.error.issues[0];
      errors.push({ rowNumber: i + rowOffset, reason: friendlyReason(issue) });
    }
  });
  return { validRows, errors };
}

function friendlyReason(issue: z.ZodIssue): string {
  const field = issue.path[0];
  if (field === "name") return "Client name is required";
  if (field === "email") return "Invalid email address";
  if (field === "phone") return "Invalid phone number";
  return issue.message;
}

/** Drop in-file duplicate emails (case/whitespace-insensitive). Rows without an email are never deduped. */
export function dedupeInFile(rows: ClientInput[]): { rows: ClientInput[]; skippedInFile: string[] } {
  const seen = new Set<string>();
  const kept: ClientInput[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    const key = row.email ? row.email.trim().toLowerCase() : null;
    if (key && seen.has(key)) {
      skipped.push(row.email ?? "");
      continue;
    }
    if (key) seen.add(key);
    kept.push(row);
  }
  return { rows: kept, skippedInFile: skipped };
}

// ---------------------------------------------------------------------------
// Line-per-field ("scraper dump") mode: records are fixed runs of lines, e.g.
//   Safe Gas Heating & Plumbing Ltd
//   http://www.crawleyplumbers.co.uk/
//   07846 750359
//   36 The Mdw, Crawley RH10 3RQ
//   N/A
//   N/A
//   N/A
//   Facebook: https://www.facebook.com/…
// ---------------------------------------------------------------------------

export const MAX_LINES_PER_RECORD = 25;

const BLANK_VALUE_RE = /^(n\/?a|none|-|—|\.|na)$/i;

const LABEL_PREFIX_RE =
  /^(facebook|instagram|twitter|x|linkedin|website|web|email|e-mail|phone|mobile|tel|telephone|whatsapp|youtube|tiktok|snapchat|address|fax)\s*:\s*(.*)$/i;

const URL_RE = /^(https?:\/\/|www\.)\S+$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type LineRole = "name" | "url" | "phone" | "email" | "na" | "label" | "other";

/** Split raw text into trimmed, non-empty lines (BOM tolerated). */
export function splitBlockLines(text: string): string[] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Strip a leading `Label:` prefix (Facebook:, Email:, Phone:, …). Only known labels are stripped. */
export function stripLabelPrefix(value: string): { label: string | null; value: string } {
  const m = value.match(LABEL_PREFIX_RE);
  if (!m) return { label: null, value };
  return { label: m[1], value: m[2].trim() };
}

function lineRole(line: string): LineRole {
  const v = line.trim();
  if (!v || BLANK_VALUE_RE.test(v)) return "na";
  if (URL_RE.test(v)) return "url";
  if (EMAIL_RE.test(v)) return "email";
  const digits = v.replace(/[\s().-]/g, "");
  if (/^\d{7,15}$/.test(digits)) return "phone";
  if (LABEL_PREFIX_RE.test(v)) return "label";
  if (/[A-Za-z]/.test(v) && v.length <= 100) return "name";
  return "other";
}

function chunkLines(lines: string[], size: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size));
  return out;
}

/** Blank placeholders (N/A, -, …) become empty; known `Label:` prefixes are stripped. */
function cleanBlockCell(value: string): string {
  const v = value.trim();
  if (!v || BLANK_VALUE_RE.test(v)) return "";
  return stripLabelPrefix(v).value;
}

/**
 * Pick the line count per record that gives the most consistent block layout.
 * Scores each candidate N (2..MAX) by how uniform the line roles are within
 * each offset across the full blocks; line 1 of block 1 being a name is a bonus.
 */
export function guessLinesPerRecord(text: string): number {
  const lines = splitBlockLines(text);
  if (lines.length < 4) return 2;
  const scores = new Map<number, number>();
  for (let n = 2; n <= MAX_LINES_PER_RECORD; n++) {
    const fullBlocks = Math.floor(lines.length / n);
    if (fullBlocks < 2) continue;
    const blocks = chunkLines(lines, n).slice(0, fullBlocks);
    let total = 0;
    for (let offset = 0; offset < n; offset++) {
      const counts = new Map<LineRole, number>();
      for (const b of blocks) {
        const role = lineRole(b[offset]);
        counts.set(role, (counts.get(role) ?? 0) + 1);
      }
      total += Math.max(...counts.values()) / blocks.length;
    }
    scores.set(n, total / n);
  }
  if (scores.size === 0) return 2;
  let best = 2;
  let bestScore = -1;
  for (const [n, s] of scores) {
    if (s > bestScore) {
      bestScore = s;
      best = n;
    }
  }
  // Period-doubling trap: 2×N scores almost as well as N for repeating dumps.
  // If a divisor of the winner scores within epsilon, prefer the smaller period.
  for (const [n, s] of scores) {
    if (best % n === 0 && n < best && s >= bestScore - 0.06) {
      best = n;
      bestScore = s;
    }
  }
  return best;
}

function commonLabelName(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) {
    const { label } = stripLabelPrefix(v);
    if (label) {
      const key = label.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] / values.length < 0.7) return null;
  const name = top[0];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Suggest what each line position holds, from the layout of the full blocks:
 * line 1 → name when every record starts with a name; URL lines → website;
 * phone lines → mobile (WhatsApp); clean single emails → email; consistent
 * `Label:` lines → a new custom field named after the label. Anything mixed
 * (e.g. junk lines) stays unmapped — the user decides.
 */
export function suggestLineMapping(lines: string[], linesPerRecord: number): ImportMappingEntry[] {
  const blocks = chunkLines(lines, linesPerRecord).filter((b) => b.length === linesPerRecord);
  const headers = Array.from({ length: linesPerRecord }, (_, i) => `Line ${i + 1}`);
  if (blocks.length === 0) return headers.map((header) => ({ header, field: null }));
  return headers.map((header, offset) => {
    const values = blocks.map((b) => b[offset]);
    if (offset === 0 && values.every((v) => lineRole(v) === "name")) return { header, field: "name" };
    const counts = new Map<LineRole, number>();
    for (const v of values) {
      const role = lineRole(v);
      counts.set(role, (counts.get(role) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
    if (top[1] / values.length < 0.7) return { header, field: null };
    if (top[0] === "url") return { header, field: "website" };
    if (top[0] === "phone") return { header, field: "mobile" };
    if (top[0] === "email") return { header, field: "email" };
    if (top[0] === "label") {
      const name = commonLabelName(values);
      return name ? { header, field: null, newFieldName: name } : { header, field: null };
    }
    return { header, field: null };
  });
}

export interface BlockPreview extends ImportPreview {
  linesPerRecord: number;
  /** Trailing lines that don't make a full record (dropped, never imported). */
  partialLines: number;
}

/** Group lines into records of `linesPerRecord` and prepare a preview (never writes). */
export function buildBlockPreview(text: string, linesPerRecord: number): BlockPreview {
  if (text.length > MAX_CSV_CHARS) {
    throw new CsvImportError("That file is too large — keep it under 1 MB.");
  }
  if (!Number.isInteger(linesPerRecord) || linesPerRecord < 1 || linesPerRecord > MAX_LINES_PER_RECORD) {
    throw new CsvImportError(`Each client must be 1–${MAX_LINES_PER_RECORD} lines.`);
  }
  const lines = splitBlockLines(text);
  if (lines.length === 0) throw new CsvImportError("Nothing to import — paste some text first.");
  const blocks = chunkLines(lines, linesPerRecord);
  const fullBlocks = blocks.filter((b) => b.length === linesPerRecord);
  return {
    headers: Array.from({ length: linesPerRecord }, (_, i) => `Line ${i + 1}`),
    mapping: suggestLineMapping(lines, linesPerRecord),
    dataRows: fullBlocks.map((b) => b.map(cleanBlockCell)),
    linesPerRecord,
    partialLines: lines.length - fullBlocks.length * linesPerRecord,
  };
}

/**
 * Apply the user's mapping choices ("field" | "custom:<id>" | "new:<name>",
 * keyed by header) on top of the auto-detected mapping (never writes).
 */
export function resolveMapping(
  auto: ImportMappingEntry[],
  mapping: Record<string, string | null | undefined> | undefined,
  customFields: { id: string; name: string }[],
): ImportMappingEntry[] {
  const byId = new Map(customFields.map((f) => [f.id, f]));
  const byName = new Map(customFields.map((f) => [f.name.trim().toLowerCase(), f]));
  return auto.map((m) => {
    if (!mapping || !(m.header in mapping)) return m;
    const v = mapping[m.header];
    if (!v) return { header: m.header, field: null };
    if (FIELD_NAMES.has(v)) return { header: m.header, field: v as ClientCsvField };
    if (v.startsWith("custom:")) {
      const field = byId.get(v.slice(7));
      return field ? { header: m.header, field: null, customFieldId: field.id } : { header: m.header, field: null };
    }
    if (v.startsWith("new:")) {
      const name = v.slice(4).trim().slice(0, 60);
      if (!name) return { header: m.header, field: null };
      const existing = byName.get(name.toLowerCase());
      return existing
        ? { header: m.header, field: null, customFieldId: existing.id }
        : { header: m.header, field: null, newFieldName: name };
    }
    return { header: m.header, field: null };
  });
}

const FIELD_NAMES = new Set<string>(CLIENT_CSV_FIELDS.map((f) => f.value));