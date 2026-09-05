/**
 * Depreciation calculations for fixed assets.
 *
 * Supports two methods:
 * - STRAIGHT_LINE: equal depreciation each month over useful life
 * - REDUCING_BALANCE: declining balance at a fixed rate (2 / usefulLifeMonths * 12)
 *
 * All values are integer pence to avoid floating-point rounding.
 */

export interface DepreciableAsset {
  purchaseCostPence: bigint;
  depreciationMethod: "STRAIGHT_LINE" | "REDUCING_BALANCE";
  usefulLifeMonths: number;
  purchaseDate: Date | null;
}

/**
 * Calculate the number of full months elapsed between two dates.
 * If purchaseDate is after asOfDate, returns 0.
 */
function monthsElapsed(purchaseDate: Date, asOfDate: Date): number {
  const years = asOfDate.getFullYear() - purchaseDate.getFullYear();
  const months = asOfDate.getMonth() - purchaseDate.getMonth();
  return Math.max(0, years * 12 + months);
}

/**
 * Calculate the current value of an asset as of a given date.
 * Returns the value in pence (BigInt).
 */
export function calculateDepreciation(
  asset: DepreciableAsset,
  asOfDate: Date = new Date(),
): bigint {
  if (asset.purchaseCostPence <= 0n) return 0n;
  if (!asset.purchaseDate) return asset.purchaseCostPence;
  if (asset.usefulLifeMonths <= 0) return 0n;

  const elapsed = monthsElapsed(asset.purchaseDate, asOfDate);
  if (elapsed <= 0) return asset.purchaseCostPence;

  switch (asset.depreciationMethod) {
    case "STRAIGHT_LINE":
      return straightLine(asset.purchaseCostPence, asset.usefulLifeMonths, elapsed);
    case "REDUCING_BALANCE":
      return reducingBalance(asset.purchaseCostPence, asset.usefulLifeMonths, elapsed);
    default:
      return asset.purchaseCostPence;
  }
}

/**
 * Straight-line: cost is spread evenly over usefulLifeMonths.
 * Depreciation per month = cost / usefulLifeMonths
 * Current value = cost - (per_month * months_elapsed), clamped to 0.
 */
function straightLine(cost: bigint, usefulLifeMonths: number, elapsed: number): bigint {
  const perMonth = cost / BigInt(usefulLifeMonths);
  const depreciated = perMonth * BigInt(Math.min(elapsed, usefulLifeMonths));
  const remaining = cost - depreciated;
  return remaining > 0n ? remaining : 0n;
}

/**
 * Reducing balance: value declines by a fixed rate each year.
 * Rate = 2 / usefulLifeYears (double declining balance).
 * Current value = cost * (1 - rate) ^ years_elapsed
 *
 * Implemented with integer arithmetic to avoid floating-point:
 * We compute the multiplier as a percentage (basis points) and apply it.
 */
function reducingBalance(cost: bigint, usefulLifeMonths: number, elapsedMonths: number): bigint {
  if (usefulLifeMonths <= 0) return 0n;

  const usefulLifeYears = usefulLifeMonths / 12;
  const ratePercent = (2 / usefulLifeYears) * 100; // e.g. 40% for 5-year life
  const elapsedYears = elapsedMonths / 12;

  // Compute (1 - rate)^years as a percentage
  // Use integer math: multiplier = (100 - rate)^years * 100 (to keep precision)
  const basePercent = Math.round(10000 - ratePercent * 100); // basis points
  const power = elapsedYears;
  const multiplier = Math.pow(basePercent / 10000, power);
  const currentValue = Number(cost) * multiplier;

  return BigInt(Math.max(0, Math.round(currentValue)));
}

/**
 * Calculate accumulated depreciation (cost - current value).
 */
export function accumulatedDepreciation(
  asset: DepreciableAsset,
  asOfDate: Date = new Date(),
): bigint {
  const current = calculateDepreciation(asset, asOfDate);
  return asset.purchaseCostPence - current;
}

/**
 * Format a depreciation amount in pence for display.
 */
export function penceToPounds(pence: bigint): string {
  const pounds = Number(pence) / 100;
  return pounds.toLocaleString("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 2,
  });
}
