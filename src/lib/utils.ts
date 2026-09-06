/**
 * Shared server helpers — deduplicates tiny pure functions previously
 * copy-pasted across invoices.ts, quotations.ts, shares.ts, etc.
 */

/** Convert BigInt/null/undefined to number|null (safe at the DB↔TS boundary). */
export function toNum(v: bigint | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

/** Add whole days to a date (returns a new Date, does not mutate). */
export function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Build a `data:` URI from raw logo bytes, or null when no logo is set.
 * Used by PDF renderers and share-link DTOs.
 */
export function logoDataUri(
  logoData: Uint8Array | null | undefined,
  logoMimeType: string | null | undefined,
): string | null {
  if (!logoData) return null;
  return `data:${logoMimeType ?? "image/png"};base64,${Buffer.from(logoData).toString("base64")}`;
}
