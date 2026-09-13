/**
 * Money maths for Quotation Master.
 *
 * UK convention, decimal-safe, fully deterministic:
 *  - all amounts are INTEGER pence (e.g. £12.50 === 1250)
 *  - all percentages are INTEGER basis points (1% === 100bp)
 *  - no floating point is ever used to store or compute money
 *
 * Numbers (JS `number`) are used as containers for integer pence only.
 * Safe well beyond realistic quote values (2^53 >>> £90 trillion).
 */

export const BP_PER_ONE = 10_000;
const DIVISOR = 10_000n;

export type Money = number; // integer pence
export type BasisPoints = number; // integer bp

/** Round-bigint-division half-up (handles negatives), returns number. */
export function mulBp(value: Money, bp: BasisPoints): Money {
  if (!Number.isSafeInteger(value)) throw new Error("mulBp: value is not a safe integer");
  if (!Number.isInteger(bp)) throw new Error("mulBp: bp is not an integer");
  const dividend = BigInt(value) * BigInt(bp);
  let q = dividend / DIVISOR;
  const rem = dividend % DIVISOR;
  const absRem = rem < 0n ? -rem : rem;
  if (absRem * 2n >= DIVISOR) q += dividend < 0n ? -1n : 1n;
  return Number(q);
}

/** value + value*pct. */
export function addBp(value: Money, bp: BasisPoints): Money {
  return value + mulBp(value, bp);
}

/** Half-away-from-zero rounding of a float to integer pence, used ONLY at input boundaries. */
export function roundPence(input: number): Money {
  if (!Number.isFinite(input)) throw new Error("roundPence: non-finite input");
  const cents = input * 100;
  const sign = cents < 0 ? -1 : 1;
  return sign * Math.floor(Math.abs(cents) + 0.5);
}

/** Round an arbitrary float quantity to milli (3dp) integer, used ONLY for non-money quantities. */
export function roundMilli(input: number): number {
  if (!Number.isFinite(input)) throw new Error("roundMilli: non-finite input");
  return Math.round(input * 1000);
}

/**
 * Multiply a (possibly fractional, non-monetary) quantity by an integer price.
 * quantity is converted to integer milli-units first, so 1.1 × 35000 is exact.
 */
export function mulQtyPrice(quantity: number, unitCostPence: Money): Money {
  if (unitCostPence === null || unitCostPence === undefined) return 0;
  if (!Number.isSafeInteger(unitCostPence)) throw new Error("mulQtyPrice: unitCostPence is not a safe integer");
  const milli = roundMilli(quantity);
  const price = BigInt(Math.trunc(unitCostPence));
  const sign = price < 0n ? -1n : 1n;
  let product = price * BigInt(milli); // price_in_milli_pence
  const rem = product % 1000n;
  const absRem = rem < 0n ? -rem : rem;
  product /= 1000n;
  if (absRem * 2n >= 1000n) product += sign;
  const result = Number(product);
  if (!Number.isSafeInteger(result)) throw new Error("mulQtyPrice: result exceeds safe integer range");
  return result;
}

/** Apply a fractional-hours × hourly-rate (both integer-based, exact). */
export function mulHoursPrice(hours: number, ratePencePerHour: Money): Money {
  return mulQtyPrice(hours, ratePencePerHour);
}

export function sum(values: Money[]): Money {
  return values.reduce((acc, v) => acc + v, 0);
}

/**
 * Parse user-entered money into integer pence.
 * Accepts "1,250", "£1,250.50", "1250.5", " 42 ", "1 250".
 */
export function parsePence(input: string): Money | null {
  if (typeof input !== "string") return null;
  const cleaned = input.replace(/[£,\s]/g, "").trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  // Parse as decimal text to avoid float drift on the hundreds digit.
  const [whole, frac] = cleaned.split(".");
  const w = whole === "" ? 0 : Number(whole);
  const f = frac ? Number(frac.padEnd(2, "0")) : 0;
  const pence = Math.abs(w) * 100 + f;
  if (!Number.isSafeInteger(pence)) return null;
  return (cleaned.startsWith("-") ? -pence : pence);
}

export function formatPenceAsGBP(pence: Money): string {
  if (!Number.isSafeInteger(pence)) {
    try {
      return fmtBigInt(BigInt(pence));
    } catch {
      return "£0.00";
    }
  }
  return fmtInt(pence);
}

/** Format pence as a plain pounds-and-pence string for an input, e.g. 2500 -> "25.00" (no £ symbol). */
export function penceToInputString(pence: Money): string {
  const sign = pence < 0 ? "-" : "";
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100);
  const p = abs % 100;
  return `${sign}${pounds.toLocaleString("en-GB")}.${String(p).padStart(2, "0")}`;
}

function fmtInt(pence: Money): string {
  const sign = pence < 0 ? "-" : "";
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100);
  const p = abs % 100;
  return `${sign}£${pounds.toLocaleString("en-GB")}.${String(p).padStart(2, "0")}`;
}

function fmtBigInt(pence: bigint): string {
  const sign = pence < 0n ? "-" : "";
  const abs = pence < 0n ? -pence : pence;
  const pounds = abs / 100n;
  const p = abs % 100n;
  return `${sign}£${pounds.toLocaleString("en-GB")}.${p.toString().padStart(2, "0")}`;
}

/** Format a basis-point percentage, e.g. 2000 -> "20%", 1250 -> "12.5%", 5 -> "0.05%" */
export function formatBpAsPercent(bp: BasisPoints): string {
  const sign = bp < 0 ? "-" : "";
  const abs = Math.abs(bp);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  if (frac === 0) return `${sign}${whole}%`;
  const fracPart = String(frac).padStart(2, "0").replace(/0+$/, "");
  return `${sign}${whole}.${fracPart}%`;
}

/** Format basis points as a numeric string usable in an input, e.g. 2000 -> "20", 1250 -> "12.5" */
export function bpToPercentString(bp: BasisPoints): string {
  const sign = bp < 0 ? "-" : "";
  const abs = Math.abs(bp);
  if (abs % 100 === 0) return `${sign}${abs / 100}`;
  return `${sign}${(abs / 100).toFixed(2).replace(/0+$/, "")}`;
}

/** Parse a percent string ("20", "12.5", "20%") into basis points. */
export function parsePercentToBp(input: string): number | null {
  if (typeof input !== "string") return null;
  const cleaned = input.replace(/%/g, "").replace(/[,\s]/g, "").trim();
  if (!/^-?\d{1,4}(\.\d{1,4})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/** Format integer pence as a plain decimal pounds string, e.g. 1250 → "12.50". No currency symbol. */
export function penceToDecimalString(pence: number): string {
  return (pence / 100).toFixed(2);
}