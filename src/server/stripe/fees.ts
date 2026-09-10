import { db } from "@/server/db";

/**
 * Get the platform fee in basis points for a business.
 * 1% = 100bp, 1.5% = 150bp, 2% = 200bp.
 */
export async function getPlatformFeeBp(businessId: string): Promise<number> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { stripePlatformFeeBp: true },
  });
  return settings?.stripePlatformFeeBp ?? 0;
}

/**
 * Calculate the platform fee in pence (integer math).
 * Returns 0 if feeBp is 0.
 */
export function calculatePlatformFee(amountPence: number, feeBp: number): number {
  if (feeBp <= 0 || amountPence <= 0) return 0;
  return Math.floor((amountPence * feeBp) / 10000);
}

/**
 * Format the fee for display (e.g. 150 → "1.5%").
 */
export function formatFeeDisplay(feeBp: number): string {
  if (feeBp <= 0) return "No fee";
  const percent = feeBp / 100;
  return `${percent % 1 === 0 ? percent.toFixed(0) : percent.toFixed(1)}%`;
}
