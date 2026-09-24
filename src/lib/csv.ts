/**
 * Shared CSV helpers.
 */

// Formula-injection prefixes (OWASP CSV injection): a cell beginning with
// =, +, -, @, tab or CR — optionally after leading spaces — can execute as a
// formula when the file is opened in a spreadsheet app.
const FORMULA_PREFIX = /^[ \t\r]*[=+@-]/;

/** Escape a CSV field: neutralise spreadsheet formula prefixes (IV-01), then
 *  quote when it contains commas, quotes, or newlines. Numeric strings such
 *  as "-12.34" keep their leading sign — they parse as numbers, not formulas. */
export function csvEscape(field: string): string {
  let value = field;
  if (FORMULA_PREFIX.test(value) && !Number.isFinite(Number(value))) {
    value = `'${value}`;
  }
  if (/[,"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}
