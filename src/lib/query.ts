/**
 * Parse an integer query param defensively: anything that isn't a
 * non-negative integer falls back to `fallback`. Prevents NaN reaching Prisma.
 * With `max`, values above the bound are clamped down (never rejected), so
 * abusive page/limit params can't fan out unbounded queries (IV-02).
 */
export function intParam(value: string | null, fallback: number, opts: { min?: number; max?: number } = {}): number {
  const min = opts.min ?? 0;
  const raw = value?.trim() ?? "";
  const n = raw === "" ? NaN : Number(raw);
  if (!Number.isInteger(n) || n < min) return fallback;
  if (opts.max !== undefined && n > opts.max) return opts.max;
  return n;
}
