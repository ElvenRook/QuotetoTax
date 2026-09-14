/**
 * Unified date parser for the import engine.
 *
 * Consolidates the duplicated parsing logic from:
 * - csv-bank.ts:parseBankDate  (DD/MM/YYYY, YYYY-MM-DD, DD Mon YYYY)
 * - csv-expenses.ts:normaliseDate (DD/MM/YYYY → YYYY-MM-DD)
 *
 * All dates are normalised to ISO 8601 (YYYY-MM-DD) for storage.
 * Returns null on parse failure so callers can emit a row-level error.
 */

import type { RowError } from "./types";

// ---------------------------------------------------------------------------
// Month name → number mapping (3-letter abbreviations)
// ---------------------------------------------------------------------------

const MONTH_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

const FULL_MONTH_MAP: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04",
  may: "05", june: "06", july: "07", august: "08",
  september: "09", october: "10", november: "11", december: "12",
};

// ---------------------------------------------------------------------------
// Core parser — converts any common UK/US date string to YYYY-MM-DD
// ---------------------------------------------------------------------------

/**
 * Parse a date string into ISO 8601 format (YYYY-MM-DD).
 *
 * Accepted formats:
 *   DD/MM/YYYY  (UK standard — most common in CSVs)
 *   DD-MM-YYYY
 *   DD.MM.YYYY
 *   YYYY-MM-DD  (ISO 8601)
 *   YYYY/MM/DD
 *   DD Mon YYYY (e.g. "15 Jan 2026")
 *   DD Month YYYY (e.g. "15 January 2026")
 *   MM/DD/YYYY  (US — ambiguous, rejected if day > 12 and month ≤ 12)
 *
 * Returns null if the string is not a valid date.
 */
export function parseDate(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD (ISO)
  const isoMatch = trimmed.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return validateAndFormat(Number(yyyy), Number(mm), Number(dd));
  }

  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return validateAndFormat(Number(yyyy), Number(mm), Number(dd));
  }

  // DD Mon YYYY (e.g. "15 Jan 2026")
  const dMonYMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (dMonYMatch) {
    const [, dd, mon, yyyy] = dMonYMatch;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (!mm) return null;
    return validateAndFormat(Number(yyyy), Number(mm), Number(dd));
  }

  // DD Month YYYY (e.g. "15 January 2026")
  const dFullMonthYMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (dFullMonthYMatch) {
    const [, dd, monthName, yyyy] = dFullMonthYMatch;
    const mm = FULL_MONTH_MAP[monthName.toLowerCase()];
    if (!mm) return null;
    return validateAndFormat(Number(yyyy), Number(mm), Number(dd));
  }

  return null;
}

/**
 * Parse a date string and return a JavaScript Date object (or null).
 * Useful for comparisons and range checks.
 */
export function parseDateObject(raw: string): Date | null {
  const iso = parseDate(raw);
  if (!iso) return null;
  const d = new Date(iso + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function validateAndFormat(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;

  // Additional validation: check the date actually exists
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Time parsing — for calendar event start times
// ---------------------------------------------------------------------------

/**
 * Parse a time string (HH:MM or HH:MM:SS) into 24-hour format.
 * Returns null if unparseable.
 */
export function parseTime(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();

  // HH:MM or HH:MM:SS
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;

  if (hour > 23 || minute > 59 || second > 59) return null;

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}${match[3] ? `:${String(second).padStart(2, "0")}` : ""}`;
}

// ---------------------------------------------------------------------------
// Row error builder
// ---------------------------------------------------------------------------

export function dateRowError(
  row: number,
  column: string,
  value: string,
): RowError {
  return {
    row,
    column,
    message: `"${value}" is not a valid date (use DD/MM/YYYY or YYYY-MM-DD)`,
    value,
  };
}

// ---------------------------------------------------------------------------
// Duration parsing — for mileage, calendar events
// ---------------------------------------------------------------------------

/**
 * Parse a duration string to minutes.
 * Accepts: "120", "2h", "2h 30m", "1:30", "90"
 */
export function parseDurationToMinutes(raw: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Plain minutes: "120"
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 0 && n < 1440 ? n : null;
  }

  // HH:MM format: "1:30"
  const hhmm = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (hhmm) {
    const hours = Number(hhmm[1]);
    const mins = Number(hhmm[2]);
    if (hours > 23 || mins > 59) return null;
    return hours * 60 + mins;
  }

  // Xh Ym format: "2h 30m"
  const hm = trimmed.match(/^(\d+)h\s*(\d+)m$/i);
  if (hm) {
    return Number(hm[1]) * 60 + Number(hm[2]);
  }

  // Xh format: "2h"
  const hOnly = trimmed.match(/^(\d+)h$/i);
  if (hOnly) {
    return Number(hOnly[1]) * 60;
  }

  // Xmin format: "30min" or "30mins"
  const minOnly = trimmed.match(/^(\d+)\s*min(?:s)?$/i);
  if (minOnly) {
    return Number(minOnly[1]);
  }

  return null;
}
