/**
 * CSV parser for business expenses.
 *
 * Expects columns: date, description, amount, category (optional),
 * vat_rate (optional — "20", "20%", "5"; amount is the GROSS total).
 * Reuses the same Papa.parse pipeline as csv-clients.ts.
 */
import Papa from "papaparse";

export const MAX_EXPENSE_IMPORT_ROWS = 5_000;
export const MAX_EXPENSE_CSV_CHARS = 1024 * 1024; // 1 MB

export interface ExpenseCsvRow {
  date: string;
  description: string;
  amount: string;
  category: string;
  /** Raw VAT rate cell (e.g. "20", "20%", "5"); empty = no VAT. */
  vat_rate: string;
  _rowIndex: number;
}

export interface ExpenseImportError {
  row: number;
  column: string;
  message: string;
}

export interface ExpenseImportPreview {
  headers: string[];
  mapping: {
    date: string | null;
    description: string | null;
    amount: string | null;
    category: string | null;
    vat_rate: string | null;
  };
  rows: ExpenseCsvRow[];
  errors: ExpenseImportError[];
}

const FIELD_SYNONYMS: Record<string, keyof ExpenseCsvRow> = {
  date: "date",
  dt: "date",
  when: "date",
  "transaction date": "date",
  "expense date": "date",
  description: "description",
  desc: "description",
  detail: "description",
  name: "description",
  narrative: "description",
  narrativetext: "description",
  amount: "amount",
  amt: "amount",
  value: "amount",
  total: "amount",
  cost: "amount",
  price: "amount",
  "net amount": "amount",
  category: "category",
  cat: "category",
  type: "category",
  "expense type": "category",
  "hmrc category": "category",
  "expense category": "category",
  vat_rate: "vat_rate",
  vatrate: "vat_rate",
  vat: "vat_rate",
  vatpercent: "vat_rate",
  vatpercentage: "vat_rate",
};

function normaliseHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
}

function mapHeaderToField(header: string): keyof ExpenseCsvRow | null {
  const norm = normaliseHeader(header);
  if (norm in FIELD_SYNONYMS) return FIELD_SYNONYMS[norm];
  return null;
}

/**
 * Parse a VAT rate cell to basis points.
 * Accepts "20", "20%", "5.0", "0"; empty/whitespace → null (no VAT).
 * Returns null for unparseable or out-of-range values (callers validate).
 */
export function parseVatRateToBp(rateStr: string): number | null {
  const cleaned = rateStr.replace(/[%\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const bp = Math.round(Number(cleaned) * 100);
  if (!Number.isFinite(bp) || bp < 0 || bp > 10_000) return null;
  return bp;
}

export function parseExpenseCsv(text: string): ExpenseImportPreview {
  const emptyMapping = { date: null, description: null, amount: null, category: null, vat_rate: null } as ExpenseImportPreview["mapping"];
  const trimmed = text.replace(/^\uFEFF/, ""); // strip BOM
  if (trimmed.length > MAX_EXPENSE_CSV_CHARS) {
    return { headers: [], mapping: { ...emptyMapping }, rows: [], errors: [{ row: 0, column: "_file", message: `File too large (max ${MAX_EXPENSE_CSV_CHARS / 1024 / 1024} MB)` }] };
  }

  const result = Papa.parse(trimmed, { skipEmptyLines: "greedy" });
  const data = result.data as string[][];
  if (data.length < 2) {
    return { headers: [], mapping: { ...emptyMapping }, rows: [], errors: [{ row: 0, column: "_file", message: "CSV must have a header row and at least one data row" }] };
  }

  const rawHeaders = data[0].map((h) => h.trim());
  const autoMapping: ExpenseImportPreview["mapping"] = { ...emptyMapping };

  for (let i = 0; i < rawHeaders.length; i++) {
    const field = mapHeaderToField(rawHeaders[i]);
    if (field && field !== "_rowIndex" && autoMapping[field] === null) {
      (autoMapping[field] as string | null) = rawHeaders[i];
    }
  }

  const dataRows = data.slice(1, MAX_EXPENSE_IMPORT_ROWS + 1);
  const errors: ExpenseImportError[] = [];
  const rows: ExpenseCsvRow[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const cols = dataRows[i];
    const rowIdx = i + 2; // 1-based, +1 for header

    const dateVal = autoMapping.date ? cols[rawHeaders.indexOf(autoMapping.date)]?.trim() ?? "" : "";
    const descVal = autoMapping.description ? cols[rawHeaders.indexOf(autoMapping.description)]?.trim() ?? "" : "";
    const amtVal = autoMapping.amount ? cols[rawHeaders.indexOf(autoMapping.amount)]?.trim() ?? "" : "";
    const catVal = autoMapping.category ? cols[rawHeaders.indexOf(autoMapping.category)]?.trim() ?? "" : "";
    const vatRateVal = autoMapping.vat_rate ? cols[rawHeaders.indexOf(autoMapping.vat_rate)]?.trim() ?? "" : "";

    if (!dateVal) errors.push({ row: rowIdx, column: "date", message: "Date is required" });
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateVal) && !/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(dateVal)) {
      errors.push({ row: rowIdx, column: "date", message: "Date must be YYYY-MM-DD or DD/MM/YYYY" });
    }
    if (!descVal) errors.push({ row: rowIdx, column: "description", message: "Description is required" });
    if (!amtVal) errors.push({ row: rowIdx, column: "amount", message: "Amount is required" });
    else {
      const cleaned = amtVal.replace(/[£,\s]/g, "");
      if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
        errors.push({ row: rowIdx, column: "amount", message: "Amount must be a number" });
      }
    }
    if (vatRateVal && parseVatRateToBp(vatRateVal) === null) {
      errors.push({ row: rowIdx, column: "vat_rate", message: "VAT rate must be a percentage (e.g. 20 or 20%)" });
    }

    rows.push({
      date: normaliseDate(dateVal),
      description: descVal,
      amount: amtVal,
      category: catVal,
      vat_rate: vatRateVal,
      _rowIndex: rowIdx,
    });
  }

  return { headers: rawHeaders, mapping: autoMapping, rows, errors };
}

function normaliseDate(raw: string): string {
  // Convert DD/MM/YYYY to YYYY-MM-DD
  const slash = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (slash) return `${slash[3]}-${slash[2].padStart(2, "0")}-${slash[1].padStart(2, "0")}`;
  return raw; // already YYYY-MM-DD
}

export function parseAmountToPence(amountStr: string): number {
  const cleaned = amountStr.replace(/[£,\s]/g, "");
  const [whole, frac] = cleaned.split(".");
  const w = whole === "" ? 0 : Number(whole);
  const f = frac ? Number(frac.padEnd(2, "0")) : 0;
  return Math.abs(w) * 100 + f;
}
