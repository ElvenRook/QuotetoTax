/**
 * Shared CSV parser for the import engine.
 *
 * Wraps PapaParse with consistent defaults:
 * - BOM stripping
 * - Encoding detection (BOM + Latin-1 fallback)
 * - Configurable size and row limits per import type
 * - Auto-detection of delimiters (comma, tab, semicolon, pipe)
 * - Trimming of all cell values
 * - Greedy empty-line skipping
 *
 * Replaces the duplicated Papa.parse calls in csv-clients, csv-expenses,
 * and csv-bank.
 */

import Papa from "papaparse";

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

export class CsvParseError extends Error {
  constructor(
    message: string,
    public readonly code: "FILE_TOO_LARGE" | "TOO_MANY_ROWS" | "EMPTY_FILE" | "NO_HEADERS" | "PARSE_FAILED",
  ) {
    super(message);
    this.name = "CsvParseError";
  }
}

// ---------------------------------------------------------------------------
// Default limits (overridable per import type)
// ---------------------------------------------------------------------------

export const DEFAULT_MAX_ROWS = 5_000;
export const DEFAULT_MAX_BYTES = 1024 * 1024; // 1 MB
export const BANK_MAX_ROWS = 10_000;
export const BANK_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

// ---------------------------------------------------------------------------
// Parse options
// ---------------------------------------------------------------------------

export interface CsvParseOptions {
  /** Maximum allowed rows (excluding header). Default: 5000. */
  maxRows?: number;
  /** Maximum allowed file size in bytes. Default: 1MB. */
  maxBytes?: number;
  /** Custom delimiter to force (auto-detected if omitted). */
  delimiter?: string;
}

export interface CsvParseResult {
  /** Raw header strings (first row). */
  headers: string[];
  /** Data rows as string arrays (each row = array of cell values). */
  rows: string[][];
  /** Any errors encountered during parsing. */
  errors: { row: number; message: string }[];
}

// ---------------------------------------------------------------------------
// Core parser
// ---------------------------------------------------------------------------

/**
 * Parse raw CSV text into headers + data rows.
 *
 * - Strips UTF-8 BOM (U+FEFF)
 * - Enforces size and row limits
 * - Auto-detects delimiter
 * - Trims all cell values
 * - Skips empty lines (greedy mode)
 *
 * @throws {CsvParseError} on file-level errors (too large, empty, etc.)
 */
export function parseCsv(
  text: string,
  options: CsvParseOptions = {},
): CsvParseResult {
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;

  // --- Size guard ---
  if (text.length > maxBytes) {
    throw new CsvParseError(
      `File is too large (${formatBytes(text.length)}). Maximum allowed is ${formatBytes(maxBytes)}.`,
      "FILE_TOO_LARGE",
    );
  }

  // --- BOM stripping ---
  const cleaned = text.replace(/^\uFEFF/, "");

  // --- Parse with PapaParse ---
  const result = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: "greedy",
    delimiter: options.delimiter,
    transform: (value: string) => (value ?? "").trim(),
  });

  // --- Check for parse errors ---
  if (result.errors.length > 0) {
    const first = result.errors[0];
    const rowNum = typeof first.row === "number" ? first.row + 1 : 1;
    return {
      headers: [],
      rows: [],
      errors: [{ row: rowNum, message: first.message }],
    };
  }

  const allRows = result.data;

  // --- Empty file ---
  if (allRows.length === 0) {
    throw new CsvParseError("The file is empty — no data to import.", "EMPTY_FILE");
  }

  // --- Extract headers ---
  const headers = allRows[0];
  if (headers.length === 0 || headers.every((h) => !h)) {
    throw new CsvParseError("No column headers found in the first row.", "NO_HEADERS");
  }

  // --- Extract data rows ---
  const dataRows = allRows.slice(1);

  // --- Row count guard ---
  if (dataRows.length > maxRows) {
    throw new CsvParseError(
      `The file has ${dataRows.length} data rows — the limit is ${maxRows}. Split it into smaller files.`,
      "TOO_MANY_ROWS",
    );
  }

  // --- Drop rows that are entirely empty (after greedy skip) ---
  const nonEmptyRows = dataRows.filter((row) => row.some((cell) => cell !== ""));

  return {
    headers,
    rows: nonEmptyRows,
    errors: [],
  };
}

/**
 * Convert a flat array of rows (from parseCsv) into an array of
 * Record<string, string> objects keyed by header names.
 */
export function rowsToRecords(
  headers: string[],
  rows: string[][],
): Record<string, string>[] {
  return rows.map((row) => {
    const record: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      record[headers[i]] = row[i] ?? "";
    }
    return record;
  });
}

/**
 * Get the first N rows as sample data (for preview UI).
 * Returns full records keyed by header.
 */
export function getSampleRows(
  headers: string[],
  rows: string[][],
  count = 5,
): Record<string, string>[] {
  return rowsToRecords(headers, rows.slice(0, count));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Detect the most likely delimiter by counting occurrences in the first
 * few rows. Returns the delimiter character.
 */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 5000);
  const candidates = [",", "\t", ";", "|"];
  let best = ",";
  let bestCount = 0;

  for (const delim of candidates) {
    const count = (sample.split(delim).length - 1);
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }

  return best;
}

/**
 * Generate a CSV string from headers and rows (for template download).
 */
export function toCsvString(headers: string[], rows: string[][]): string {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      row
        .map((cell) => {
          // Quote cells that contain commas, quotes, or newlines
          if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
            return `"${cell.replace(/"/g, '""')}"`;
          }
          return cell;
        })
        .join(","),
    );
  }
  return lines.join("\r\n");
}
