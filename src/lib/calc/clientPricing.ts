/**
 * Client-facing pricing projection.
 *
 * The internal pricing engine adds markup, overhead, contingency and profit on
 * top of each line's raw cost. None of those belong on a client-facing
 * quotation, so when finalising one we fold them into the per-line prices.
 *
 * distributePence splits a target amount across line weights proportionally
 * (round-half-up) and absorbs the rounding remainder into the last line so the
 * returned charges ALWAYS sum exactly to target.
 */

export function distributePence(weights: number[], target: number): number[] {
  if (weights.length === 0) return [];
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return weights.map(() => 0);
  const out: number[] = new Array(weights.length);
  let remaining = target;
  for (let i = 0; i < weights.length; i++) {
    if (i === weights.length - 1) {
      out[i] = remaining;
    } else {
      const share = Math.round((target * weights[i]) / total);
      out[i] = share;
      remaining -= share;
    }
  }
  return out;
}
