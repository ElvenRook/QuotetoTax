/**
 * Shared row-level validation for the import engine.
 *
 * Provides a generic validation pipeline that:
 * 1. Maps CSV cells to an object using the resolved mapping
 * 2. Runs a Zod schema against each row
 * 3. Collects row-level errors in a standardised format
 * 4. Supports partial imports (valid rows imported, invalid skipped)
 *
 * Replaces the duplicated validation patterns across csv-clients,
 * csv-expenses, and csv-bank.
 */

import type { z } from "zod";
import type { ImportMappingEntry, RowError } from "./types";

// ---------------------------------------------------------------------------
// Core validation pipeline
// ---------------------------------------------------------------------------

export interface ValidateRowsOptions {
  /** The parsed data rows (array of cell arrays). */
  rows: string[][];
  /** The resolved column mapping. */
  mapping: ImportMappingEntry[];
  /** Zod schema to validate each row object against. */
  schema: z.ZodType;
  /** 1-based row number offset (default 2 = CSV where row 1 is header). */
  rowOffset?: number;
  /** Maximum errors to collect before stopping (default: 100). */
  maxErrors?: number;
  /** Optional pre-transform function to modify the record before validation. */
  transform?: (record: Record<string, string>) => Record<string, string>;
}

export interface ValidateRowsResult {
  /** Rows that passed validation, as parsed objects. */
  validRows: Record<string, string>[];
  /** Row-level errors for rows that failed validation. */
  errors: RowError[];
  /** Total rows processed. */
  totalRows: number;
  /** Number of valid rows. */
  validCount: number;
  /** Number of invalid rows. */
  errorCount: number;
}

/**
 * Validate every data row against a Zod schema.
 *
 * Each row is converted from a cell array to a Record<string, string>
 * using the mapping, then validated. Errors are collected with row
 * numbers and column names for precise UI display.
 */
export function validateRows(
  options: ValidateRowsOptions,
): ValidateRowsResult {
  const {
    rows,
    mapping,
    schema,
    rowOffset = 2,
    maxErrors = 100,
    transform,
  } = options;

  const validRows: Record<string, string>[] = [];
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i];
    const rowNum = i + rowOffset;

    // Build a record from the mapped fields
    const record: Record<string, string> = {};
    for (let col = 0; col < mapping.length; col++) {
      const m = mapping[col];
      if (m.field) {
        record[m.field] = (cells[col] ?? "").trim();
      }
    }

    // Optional pre-validation transform
    const toValidate = transform ? transform(record) : record;

    // Validate with Zod
    const result = schema.safeParse(toValidate);

    if (result.success) {
      validRows.push(toValidate);
    } else {
      // Collect the first error per row (most actionable for the user)
      const issue = result.error.issues[0];
      const field = issue.path[0] ? String(issue.path[0]) : "_row";
      errors.push({
        row: rowNum,
        column: field,
        message: friendlyErrorMessage(issue),
        value: record[field] ?? "",
      });

      // Stop collecting after maxErrors to avoid memory issues on huge files
      if (errors.length >= maxErrors) break;
    }
  }

  return {
    validRows,
    errors,
    totalRows: rows.length,
    validCount: validRows.length,
    errorCount: errors.length,
  };
}

// ---------------------------------------------------------------------------
// Error message formatting — make Zod errors user-friendly
// ---------------------------------------------------------------------------

function friendlyErrorMessage(issue: z.ZodIssue): string {
  const pathArr = issue.path.map((p) => (typeof p === "symbol" ? String(p) : p));

  switch (issue.code) {
    case "too_small":
      if ("minimum" in issue && issue.minimum === 1) {
        return `${formatFieldName(pathArr)} is required`;
      }
      return `${formatFieldName(pathArr)} is too small`;
    case "too_big":
      return `${formatFieldName(pathArr)} is too long`;
    case "invalid_type": {
      const received = "received" in issue ? String((issue as { received: unknown }).received) : "";
      if (received === "undefined" || received === "null") {
        return `${formatFieldName(pathArr)} is required`;
      }
      return `${formatFieldName(pathArr)} has an invalid value`;
    }
    case "invalid_format":
      return `${formatFieldName(pathArr)} is not in a valid format`;
    case "invalid_value": {
      const options = "values" in issue ? (issue as { values: unknown }).values : undefined;
      if (Array.isArray(options)) {
        return `${formatFieldName(pathArr)} must be one of: ${options.join(", ")}`;
      }
      return `${formatFieldName(pathArr)} has an invalid value`;
    }
    default:
      return issue.message || `${formatFieldName(pathArr)} is invalid`;
  }
}

function formatFieldName(path: (string | number)[]): string {
  if (path.length === 0) return "Row";
  const name = String(path[0]);
  return name
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

// ---------------------------------------------------------------------------
// In-file deduplication
// ---------------------------------------------------------------------------

export interface DedupeResult {
  rows: Record<string, string>[];
  skippedInFile: number;
  duplicateKeys: string[];
}

/**
 * Deduplicate rows within a file by a key function.
 * First occurrence is kept; subsequent duplicates are skipped.
 *
 * @param rows - Array of validated row objects.
 * @param keyFn - Function that returns a deduplication key from a row.
 *                Return null/undefined to never dedup that row.
 */
export function dedupeInFile<T extends Record<string, string>>(
  rows: T[],
  keyFn: (row: T) => string | null | undefined,
): DedupeResult {
  const seen = new Set<string>();
  const kept: T[] = [];
  const skipped: string[] = [];

  for (const row of rows) {
    const key = keyFn(row);
    if (key) {
      const normalised = key.trim().toLowerCase();
      if (seen.has(normalised)) {
        skipped.push(key);
        continue;
      }
      seen.add(normalised);
    }
    kept.push(row);
  }

  return {
    rows: kept,
    skippedInFile: skipped.length,
    duplicateKeys: skipped,
  };
}

// ---------------------------------------------------------------------------
// Status validation helpers
// ---------------------------------------------------------------------------

/**
 * Validate that a status string is one of the allowed values.
 * Case-insensitive matching with output normalised to uppercase.
 */
export function validateStatus(
  value: string,
  allowed: readonly string[],
): string | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  if (allowed.includes(upper)) return upper;
  return null;
}

/**
 * Common status sets used across import types.
 */
export const INVOICE_STATUSES = ["DRAFT", "SENT", "PARTIAL", "PAID", "OVERDUE", "VOID", "ISSUED"] as const;
export const QUOTE_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"] as const;
export const SUPPLIER_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"] as const;
export const ASSET_STATUSES = ["ACTIVE", "DISPOSED", "RETIRED"] as const;
export const CERTIFICATE_STATUSES = ["COMPLETED", "PENDING", "EXPIRED", "FAILED"] as const;
export const CALENDAR_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
export const PO_STATUSES = ["DRAFT", "SENT", "ACKNOWLEDGED", "RECEIVED", "CANCELLED"] as const;
export const VEHICLE_TYPES = ["car", "motorcycle", "bicycle"] as const;
export const DEPRECIATION_METHODS = ["STRAIGHT_LINE", "DECLINING_BALANCE", "NONE"] as const;
