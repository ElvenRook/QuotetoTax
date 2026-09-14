/**
 * Error recovery utilities for the import engine.
 *
 * Provides functions to:
 * - Generate downloadable error CSVs with an added "Error" column
 * - Re-upload fixed error rows through the existing import flow
 *
 * Error CSVs preserve the original headers so the user can fix rows
 * and re-upload through the normal import flow.
 */

import type { RowError } from "./types";

// ---------------------------------------------------------------------------
// Generate error CSV for download
// ---------------------------------------------------------------------------

/**
 * Build a CSV string from the original CSV text and validation errors.
 *
 * The output adds an `_Error` column to each error row so the user can see
 * exactly what went wrong, fix the data, and re-upload the corrected file.
 *
 * Only rows with errors are included — valid rows are omitted so the user
 * focuses on what needs fixing.
 *
 * @param csvText  The original raw CSV text (headers + data rows).
 * @param errors   Row-level validation errors from the import preview.
 * @returns CSV string ready for download.
 */
export function generateErrorCsv(csvText: string, errors: RowError[]): string {
  if (errors.length === 0) return "";

  // Parse the original CSV to get headers and rows
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return "";

  const headers = parseCsvLine(lines[0]);
  const errorRowsByNum = new Map<number, RowError[]>();
  for (const err of errors) {
    const existing = errorRowsByNum.get(err.row) ?? [];
    existing.push(err);
    errorRowsByNum.set(err.row, existing);
  }

  // Build output CSV with error column
  const outHeaders = [...headers, "_Error"];
  const outLines = [outHeaders.map(escapeCsvCell).join(",")];

  // Rows are 1-indexed in errors, 0-indexed in the lines array (offset by 1 for header)
  for (const [rowNum, rowErrors] of errorRowsByNum) {
    const lineIndex = rowNum - 1; // row 2 = index 1 in lines array
    if (lineIndex < 1 || lineIndex >= lines.length) continue;

    const cells = parseCsvLine(lines[lineIndex]);
    const errorSummary = rowErrors.map((e) => `[${e.column}] ${e.message}`).join("; ");
    const row = [...cells, errorSummary];
    outLines.push(row.map(escapeCsvCell).join(","));
  }

  return outLines.join("\r\n");
}

// ---------------------------------------------------------------------------
// CSV line parser (handles quoted fields)
// ---------------------------------------------------------------------------

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++; // skip escaped quote
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        cells.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
  }
  cells.push(current);
  return cells;
}

// ---------------------------------------------------------------------------
// CSV cell escaping
// ---------------------------------------------------------------------------

function escapeCsvCell(cell: string): string {
  if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

// ---------------------------------------------------------------------------
// Client-side download helper
// ---------------------------------------------------------------------------

/**
 * Trigger a browser download of the error CSV.
 * Safe to call from any client component.
 */
export function downloadErrorCsv(csvText: string, filename: string): void {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
