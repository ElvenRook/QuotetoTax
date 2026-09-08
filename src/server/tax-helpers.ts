import "server-only";

/**
 * Shared helpers for self-assessment tax year API routes.
 * Reduces duplication across employment, property, savings, etc. CRUD routes.
 */
import { getBusinessIdForOwner } from "@/server/businesses";
import { ApiError } from "@/server/errors";

/**
 * Validate a tax year string and return the numeric value.
 * Throws ApiError(400) if invalid.
 */
export function parseTaxYear(taxYearStr: string): number {
  const taxYear = Number(taxYearStr);
  if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
    throw new ApiError("Invalid tax year", 400);
  }
  return taxYear;
}

/**
 * Resolve the business ID for the authenticated user.
 * Throws ApiError(404) if no business found.
 */
export async function requireBusinessId(userId: string): Promise<string> {
  const businessId = await getBusinessIdForOwner(userId);
  if (!businessId) throw new ApiError("Business not found", 404);
  return businessId;
}

/**
 * Convert a pence value to a safe number, or throw if invalid.
 */
export function toPence(value: unknown, fieldName: string): bigint {
  if (value === undefined || value === null) return BigInt(0);
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new ApiError(`Invalid ${fieldName}: must be a non-negative number`, 400);
  }
  return BigInt(Math.round(n));
}

/**
 * Convert a string date field to a Date, or return null.
 */
export function toDate(value: unknown): Date | null {
  if (!value || typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Convert a boolean field.
 */
export function toBool(value: unknown, defaultVal = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value === "true" || value === "1";
  return defaultVal;
}

/**
 * Convert a Prisma record's BigInt fields to plain numbers for JSON serialization.
 */
export function bigintToNumber<T extends Record<string, unknown>>(obj: T, ...keys: string[]): T {
  const result = { ...obj };
  for (const key of keys) {
    if (key in result && typeof result[key] === "bigint") {
      (result as Record<string, unknown>)[key] = Number(result[key]);
    }
  }
  return result;
}
