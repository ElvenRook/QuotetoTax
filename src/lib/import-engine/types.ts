import type { z } from "zod";

/**
 * Shared types for the import engine.
 *
 * All import types (clients, invoices, suppliers, mileage, expenses, etc.)
 * use these common types so the generic API route and hub UI can work
 * uniformly across every import flow.
 */

// ---------------------------------------------------------------------------
// Import configuration — passed by each import type's handler
// ---------------------------------------------------------------------------

export interface ImportConfig {
  /** Unique type identifier, e.g. "clients", "invoices", "suppliers". */
  type: ImportType;
  /** Human-readable label, e.g. "Clients", "Invoices". */
  label: string;
  /** Maximum rows allowed per import file. */
  maxRows: number;
  /** Maximum file size in bytes. */
  maxBytes: number;
  /** CSV column headers that must be present (auto-mapped). */
  requiredFields: string[];
  /** Field name → array of synonym headers for fuzzy auto-mapping. */
  synonymMap: Record<string, string[]>;
  /** Per-row Zod validation schema. */
  validator: z.ZodType;
}

export type ImportType =
  | "clients"
  | "invoices"
  | "quotes"
  | "suppliers"
  | "mileage"
  | "expenses"
  | "assets"
  | "certificates"
  | "calendar"
  | "purchase-orders";

// ---------------------------------------------------------------------------
// Row-level and file-level error types
// ---------------------------------------------------------------------------

export interface RowError {
  /** 1-based row number in the CSV (row 1 = header). */
  row: number;
  /** Column name or field name the error relates to. */
  column: string;
  /** Human-readable error message. */
  message: string;
  /** The raw value that caused the error (for display/debugging). */
  value: string;
}

// ---------------------------------------------------------------------------
// Mapping types — CSV header → field name
// ---------------------------------------------------------------------------

export interface ImportMappingEntry {
  /** Original CSV header string. */
  header: string;
  /** Auto-mapped or user-selected field name (null = unmapped/ignored). */
  field: string | null;
  /** Confidence score 0–1 from auto-mapping (informational). */
  confidence: number;
}

// ---------------------------------------------------------------------------
// Preview types — returned by dry-run (no confirm)
// ---------------------------------------------------------------------------

export interface ImportPreview {
  /** Original CSV headers (preserved). */
  headers: string[];
  /** Per-header field mapping with confidence scores. */
  mapping: ImportMappingEntry[];
  /** First N rows as sample data (for UI display). */
  sampleRows: Record<string, string>[];
  /** Total number of data rows parsed. */
  totalRows: number;
  /** Number of rows that passed validation. */
  validCount: number;
  /** Number of rows with validation errors. */
  errorCount: number;
  /** Row-level validation errors (may be paginated for huge files). */
  errors: RowError[];
}

// ---------------------------------------------------------------------------
// Result types — returned after confirm (actual import)
// ---------------------------------------------------------------------------

export interface ImportResult {
  /** Number of records successfully created. */
  imported: number;
  /** Number of records skipped because they already exist (dedup). */
  skippedExisting: number;
  /** Number of rows skipped within the file (in-file duplicates). */
  skippedInFile: number;
  /** Number of rows with errors (not imported). */
  errorCount: number;
  /** Row-level errors from the import run. */
  errors: RowError[];
}

// ---------------------------------------------------------------------------
// Template types — for CSV download templates
// ---------------------------------------------------------------------------

export interface CsvTemplate {
  /** Import type this template is for. */
  type: ImportType;
  /** Human-readable name, e.g. "Client Import Template". */
  name: string;
  /** Column headers (with asterisk for required). */
  headers: CsvTemplateHeader[];
  /** 2–3 example rows. */
  exampleRows: string[][];
}

export interface CsvTemplateHeader {
  /** Column header text. */
  label: string;
  /** Whether this column is required for import. */
  required: boolean;
}
