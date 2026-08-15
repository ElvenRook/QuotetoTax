/**
 * Parse an integer query param defensively: anything that isn't a
 * non-negative integer falls back to `fallback`. Prevents NaN reaching Prisma.
 */
export function intParam(value: string | null, fallback: number, opts: { min?: number } = {}): number {
  const min = opts.min ?? 0;
  const raw = value?.trim() ?? "";
  const n = raw === "" ? NaN : Number(raw);
  return Number.isInteger(n) && n >= min ? n : fallback;
}