/**
 * Unified money parser for the import engine.
 *
 * Consolidates the duplicated parsing logic from:
 * - csv-bank.ts:parseBankAmount  (parenthesised negatives, £ prefix)
 * - csv-expenses.ts:parseAmountToPence (basic £/comma strip)
 *
 * All monetary values in the system are integer pence. This module
 * converts any common UK/US money string to pence, returning null
 * on parse failure so callers can emit a row-level error.
 */

import type { RowError } from "./types";

// ---------------------------------------------------------------------------
// Core parser — converts a money string to integer pence
// ---------------------------------------------------------------------------

/**
 * Parse a money string into integer pence.
 *
 * Accepts:
 *   £1,250.50  → 125050
 *   (1,250.50) → -125050  (parenthesised = negative, accounting convention)
 *   -1250.50   → -125050
 *   1250.50    → 125050
 *   1250       → 125000
 *   " "  or "" → null (treat as missing, not zero — caller decides)
 *
 * Returns null if the string is not a valid money amount.
 */
export function parseMoneyToPence(raw: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return null;

  // Detect parenthesised negatives: (1,250.50)
  const isNegative =
    (trimmed.startsWith("(") && trimmed.endsWith(")")) ||
    trimmed.startsWith("-");

  const cleaned = trimmed
    .replace(/[()]/g, "")
    .replace(/[£$€]/g, "")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .trim();

  // Must be a valid decimal with 0–2 fraction digits
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [whole, frac] = cleaned.split(".");
  const w = whole === "" ? 0 : Math.abs(Number(whole));
  const f = frac ? Number(frac.padEnd(2, "0")) : 0;
  const pence = w * 100 + f;

  return isNegative ? -pence : pence;
}

/**
 * Parse a non-negative money string (for fields like totals, costs).
 * Returns null on failure or negative values.
 */
export function parseMoneyToPositivePence(raw: string): number | null {
  const pence = parseMoneyToPence(raw);
  if (pence === null || pence < 0) return null;
  return pence;
}

/**
 * Parse a percentage string to basis points (1% = 100bp).
 *
 * Accepts: "20%", "20", "0.20", "20.0"
 * Returns null if unparseable.
 */
export function parsePercentString(raw: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/%/g, "");
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  // If the value is <= 100 and has a decimal, treat as whole percent (20.0 → 2000bp)
  // If > 100, treat as basis points already
  if (num <= 100) {
    return Math.round(num * 100);
  }
  return Math.round(num);
}

// ---------------------------------------------------------------------------
// Row error builder — creates a typed RowError for money fields
// ---------------------------------------------------------------------------

export function moneyRowError(
  row: number,
  column: string,
  value: string,
): RowError {
  return {
    row,
    column,
    message: `"${value}" is not a valid amount`,
    value,
  };
}
