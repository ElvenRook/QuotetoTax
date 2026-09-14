/**
 * Fuzzy synonym-based column auto-mapper for the import engine.
 *
 * Maps CSV headers to target field names using synonym dictionaries
 * with confidence scoring. Supports:
 * - Exact synonym matches (high confidence)
 * - Normalised substring matching (medium confidence)
 * - User override mapping (highest priority)
 *
 * Replaces the 3 separate `mapHeaderToField` implementations in
 * csv-clients, csv-expenses, and csv-bank.
 */

import type { ImportMappingEntry } from "./types";

// ---------------------------------------------------------------------------
// Header normalisation — shared across all import types
// ---------------------------------------------------------------------------

/**
 * Normalise a header string for matching:
 * - Lowercase
 * - Strip all non-alphanumeric characters
 * - Collapse whitespace
 *
 * Examples:
 *   "Client Name"     → "client name"
 *   "Amount (£)"      → "amount"
 *   "Invoice Number"  → "invoice number"
 *   "  spaces  here " → "spaces here"
 */
export function normaliseHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// ---------------------------------------------------------------------------
// Core mapper — synonym-based with confidence scoring
// ---------------------------------------------------------------------------

/**
 * Build a mapping from CSV headers to target field names.
 *
 * @param csvHeaders - The raw CSV header strings.
 * @param synonymMap - Field name → array of synonym strings to match against.
 * @param userOverrides - Optional user-provided overrides (header → field).
 *                        Highest priority — takes precedence over auto-mapping.
 * @returns Array of ImportMappingEntry with confidence scores.
 */
export function mapHeaders(
  csvHeaders: string[],
  synonymMap: Record<string, string[]>,
  userOverrides?: Record<string, string | null>,
): ImportMappingEntry[] {
  // Build reverse lookup: normalised synonym → { field, original synonym }
  const reverseMap = new Map<string, { field: string; synonym: string }>();
  for (const [field, synonyms] of Object.entries(synonymMap)) {
    for (const syn of synonyms) {
      reverseMap.set(normaliseHeader(syn), { field, synonym: syn });
    }
  }

  return csvHeaders.map((header) => {
    // User overrides take absolute precedence
    if (userOverrides && header in userOverrides) {
      return {
        header,
        field: userOverrides[header] ?? null,
        confidence: 1,
      };
    }

    const norm = normaliseHeader(header);
    if (!norm) return { header, field: null, confidence: 0 };

    // Exact normalised match against synonyms
    const exact = reverseMap.get(norm);
    if (exact) {
      return {
        header,
        field: exact.field,
        confidence: 1,
      };
    }

    // Substring containment — check if any synonym is contained in the header
    // or vice versa (for partial matches like "invoice number" matching "number")
    let bestMatch: { field: string; confidence: number } | null = null;
    for (const [synNorm, entry] of reverseMap) {
      if (synNorm.length < 3) continue; // Skip very short synonyms for substring

      if (norm.includes(synNorm) || synNorm.includes(norm)) {
        const confidence = 0.7;
        if (!bestMatch || confidence > bestMatch.confidence) {
          bestMatch = { field: entry.field, confidence };
        }
      }
    }

    if (bestMatch) {
      return {
        header,
        field: bestMatch.field,
        confidence: bestMatch.confidence,
      };
    }

    return { header, field: null, confidence: 0 };
  });
}

// ---------------------------------------------------------------------------
// Reverse mapping — field → header (for generating CSV templates)
// ---------------------------------------------------------------------------

/**
 * Find the CSV header that maps to a given field, if any.
 */
export function findHeaderForField(
  mapping: ImportMappingEntry[],
  field: string,
): string | null {
  const entry = mapping.find((m) => m.field === field);
  return entry?.header ?? null;
}

/**
 * Get all unmapped headers (field = null).
 */
export function getUnmappedHeaders(mapping: ImportMappingEntry[]): string[] {
  return mapping.filter((m) => m.field === null).map((m) => m.header);
}

/**
 * Get all mapped headers (field != null).
 */
export function getMappedHeaders(mapping: ImportMappingEntry[]): ImportMappingEntry[] {
  return mapping.filter((m) => m.field !== null);
}

// ---------------------------------------------------------------------------
// Validation — check required fields are mapped
// ---------------------------------------------------------------------------

export interface MissingField {
  field: string;
  synonyms: string[];
}

/**
 * Check that all required fields have been mapped to a CSV header.
 * Returns an array of missing fields (empty if all mapped).
 */
export function findMissingFields(
  mapping: ImportMappingEntry[],
  requiredFields: string[],
): MissingField[] {
  const mappedFields = new Set(mapping.filter((m) => m.field).map((m) => m.field));
  const missing: MissingField[] = [];

  for (const field of requiredFields) {
    if (!mappedFields.has(field)) {
      missing.push({ field, synonyms: [] });
    }
  }

  return missing;
}
