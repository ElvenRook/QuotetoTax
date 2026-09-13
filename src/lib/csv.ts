/**
 * Shared CSV helpers.
 */

/** Escape a CSV field if it contains commas, quotes, or newlines. */
export function csvEscape(field: string): string {
  if (/[,"\n\r]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}
