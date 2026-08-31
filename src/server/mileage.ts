import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";

// ---------------------------------------------------------------------------
// HMRC Approved Mileage Allowance Payments (AMAP) rates
// 2025/26: 45p/mile first 10,000 miles, 25p/mile thereafter (car/van).
// Motorcycle: 24p/mile flat. Bicycle: 20p/mile flat.
// ---------------------------------------------------------------------------

interface MileageRateTier {
  upToMiles: number; // upper bound (cumulative); 0 = unlimited
  ratePence: number;
}

interface MileageRateConfig {
  tiers: Record<string, MileageRateTier[]>; // keyed by vehicleType
}

const HMRC_DEFAULT_RATES: Record<string, MileageRateTier[]> = {
  car: [
    { upToMiles: 10_000, ratePence: 45 },
    { upToMiles: 0, ratePence: 25 }, // 0 = no upper bound
  ],
  motorcycle: [{ upToMiles: 0, ratePence: 24 }],
  bicycle: [{ upToMiles: 0, ratePence: 20 }],
};

export function parseMileageRateConfig(json: string | null | undefined): MileageRateConfig {
  if (!json) return { tiers: HMRC_DEFAULT_RATES };
  try {
    const parsed = JSON.parse(json) as Partial<MileageRateConfig>;
    if (parsed.tiers && typeof parsed.tiers === "object") {
      return { tiers: parsed.tiers };
    }
  } catch {
    // fall through
  }
  return { tiers: HMRC_DEFAULT_RATES };
}

/**
 * Calculate the mileage amount using HMRC tiered rates.
 * `previousMiles` is the cumulative miles driven so far in the tax year,
 * used to determine which tier applies for the new journey.
 */
export function calculateMileageAmount(
  distanceMiles: number,
  vehicleType: string,
  previousMilesInYear: number,
  config: MileageRateConfig,
): { ratePerMilePence: number; amountPence: number } {
  const tiers = config.tiers[vehicleType] ?? config.tiers.car ?? [{ upToMiles: 0, ratePence: 25 }];
  const adjustedDistance = distanceMiles;
  let remaining = adjustedDistance;
  let totalPence = 0;
  let appliedRate = tiers[tiers.length - 1]?.ratePence ?? 25;

  for (const tier of tiers) {
    if (remaining <= 0) break;
    appliedRate = tier.ratePence;

    if (tier.upToMiles === 0) {
      // Unlimited tier — applies to all remaining distance
      totalPence += remaining * tier.ratePence;
      remaining = 0;
    } else {
      const available = Math.max(0, tier.upToMiles - previousMilesInYear);
      const useMiles = Math.min(remaining, available);
      totalPence += useMiles * tier.ratePence;
      remaining -= useMiles;
    }
  }

  return {
    ratePerMilePence: appliedRate,
    amountPence: Math.round(totalPence),
  };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MileageLogDto {
  id: string;
  businessId: string;
  date: string;
  fromAddress: string;
  toAddress: string;
  purpose: string;
  distanceMiles: number;
  ratePerMilePence: number;
  amountPence: number;
  vehicleType: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MileageSummary {
  taxYear: number;
  totalMiles: number;
  totalAmountPence: number;
  byVehicleType: Record<string, { miles: number; amountPence: number }>;
  ytdMiles: number;
  ytdAmountPence: number;
}

// ---------------------------------------------------------------------------
// Tax year helpers (UK: 6 April → 5 April)
// ---------------------------------------------------------------------------

export function getTaxYearForDate(date: Date): number {
  const month = date.getMonth(); // 0-indexed
  const day = date.getDate();
  const year = date.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

export function getTaxYearRange(taxYear: number): { start: Date; end: Date } {
  return {
    start: new Date(taxYear - 1, 3, 6), // 6 April
    end: new Date(taxYear, 3, 5),        // 5 April
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

function serializeMileageLog(log: {
  id: string;
  businessId: string;
  date: Date;
  fromAddress: string;
  toAddress: string;
  purpose: string;
  distanceMiles: number;
  ratePerMilePence: number;
  amountPence: bigint;
  vehicleType: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): MileageLogDto {
  return {
    id: log.id,
    businessId: log.businessId,
    date: log.date.toISOString(),
    fromAddress: log.fromAddress,
    toAddress: log.toAddress,
    purpose: log.purpose,
    distanceMiles: log.distanceMiles,
    ratePerMilePence: log.ratePerMilePence,
    amountPence: Number(log.amountPence),
    vehicleType: log.vehicleType,
    notes: log.notes,
    createdAt: log.createdAt.toISOString(),
    updatedAt: log.updatedAt.toISOString(),
  };
}

export async function getMileageRateConfig(businessId: string): Promise<MileageRateConfig> {
  const settings = await db.businessSettings.findFirst({
    where: { businessId },
    select: { mileageRateConfig: true },
  });
  return parseMileageRateConfig(settings?.mileageRateConfig);
}

/**
 * Get cumulative miles driven in the current tax year for a given vehicle type.
 * Used to determine which HMRC rate tier applies.
 */
async function getYearToDateMiles(
  businessId: string,
  vehicleType: string,
  taxYear: number,
): Promise<number> {
  const { start, end } = getTaxYearRange(taxYear);
  const result = await db.mileageLog.aggregate({
    where: {
      businessId,
      vehicleType,
      date: { gte: start, lte: end },
    },
    _sum: { distanceMiles: true },
  });
  return result._sum.distanceMiles ?? 0;
}

export async function createMileageLog(
  ownerId: string,
  data: {
    date: Date;
    fromAddress: string;
    toAddress: string;
    purpose: string;
    distanceMiles: number;
    vehicleType?: string;
    notes?: string;
  },
): Promise<MileageLogDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  if (data.distanceMiles <= 0 || data.distanceMiles > 10_000) {
    throw new ApiError("Distance must be between 0 and 10,000 miles", 400);
  }

  const vehicleType = data.vehicleType ?? "car";
  const config = await getMileageRateConfig(businessId);
  const taxYear = getTaxYearForDate(data.date);
  const previousMiles = await getYearToDateMiles(businessId, vehicleType, taxYear);

  const { ratePerMilePence, amountPence } = calculateMileageAmount(
    data.distanceMiles,
    vehicleType,
    previousMiles,
    config,
  );

  const created = await db.mileageLog.create({
    data: {
      businessId,
      date: data.date,
      fromAddress: data.fromAddress.trim(),
      toAddress: data.toAddress.trim(),
      purpose: data.purpose.trim(),
      distanceMiles: data.distanceMiles,
      ratePerMilePence,
      amountPence: BigInt(amountPence),
      vehicleType,
      notes: data.notes?.trim() ?? null,
    },
  });

  return serializeMileageLog(created);
}

export async function updateMileageLog(
  ownerId: string,
  logId: string,
  data: {
    date?: Date;
    fromAddress?: string;
    toAddress?: string;
    purpose?: string;
    distanceMiles?: number;
    vehicleType?: string;
    notes?: string | null;
  },
): Promise<MileageLogDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const existing = await db.mileageLog.findFirst({
    where: { id: logId, businessId },
  });
  if (!existing) throw new ApiError("Mileage log not found", 404);

  // Merge updates
  const newDate = data.date ?? existing.date;
  const newVehicleType = data.vehicleType ?? existing.vehicleType;
  const newDistance = data.distanceMiles ?? existing.distanceMiles;

  if (newDistance <= 0 || newDistance > 10_000) {
    throw new ApiError("Distance must be between 0 and 10,000 miles", 400);
  }

  // Recalculate amount if distance, vehicle type, or date changed
  const needsRecalc =
    data.distanceMiles !== undefined ||
    data.vehicleType !== undefined ||
    data.date !== undefined;

  let ratePerMilePence = existing.ratePerMilePence;
  let amountPence = Number(existing.amountPence);

  if (needsRecalc) {
    const config = await getMileageRateConfig(businessId);
    const taxYear = getTaxYearForDate(newDate);
    // Exclude this log's distance from year-to-date calculation
    const otherMiles = await getYearToDateMilesExcluding(
      businessId,
      newVehicleType,
      taxYear,
      logId,
    );
    const result = calculateMileageAmount(newDistance, newVehicleType, otherMiles, config);
    ratePerMilePence = result.ratePerMilePence;
    amountPence = result.amountPence;
  }

  const updateData: Record<string, unknown> = {};
  if (data.date) updateData.date = data.date;
  if (data.fromAddress) updateData.fromAddress = data.fromAddress.trim();
  if (data.toAddress) updateData.toAddress = data.toAddress.trim();
  if (data.purpose) updateData.purpose = data.purpose.trim();
  if (data.distanceMiles !== undefined) updateData.distanceMiles = data.distanceMiles;
  if (data.vehicleType) updateData.vehicleType = data.vehicleType;
  if (data.notes !== undefined) updateData.notes = data.notes?.trim() ?? null;
  if (needsRecalc) {
    updateData.ratePerMilePence = ratePerMilePence;
    updateData.amountPence = BigInt(amountPence);
  }

  const updated = await db.mileageLog.update({
    where: { id: logId },
    data: updateData,
  });

  return serializeMileageLog(updated);
}

async function getYearToDateMilesExcluding(
  businessId: string,
  vehicleType: string,
  taxYear: number,
  excludeId: string,
): Promise<number> {
  const { start, end } = getTaxYearRange(taxYear);
  const result = await db.mileageLog.aggregate({
    where: {
      businessId,
      vehicleType,
      date: { gte: start, lte: end },
      id: { not: excludeId },
    },
    _sum: { distanceMiles: true },
  });
  return result._sum.distanceMiles ?? 0;
}

export async function deleteMileageLog(ownerId: string, logId: string) {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const existing = await db.mileageLog.findFirst({
    where: { id: logId, businessId },
  });
  if (!existing) throw new ApiError("Mileage log not found", 404);

  await db.mileageLog.delete({ where: { id: logId } });
}

export async function listMileageLogs(
  ownerId: string,
  filters?: {
    startDate?: Date;
    endDate?: Date;
    vehicleType?: string;
    year?: number;
  },
): Promise<MileageLogDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const where: Record<string, unknown> = { businessId };

  if (filters?.startDate || filters?.endDate) {
    const dateFilter: Record<string, Date> = {};
    if (filters.startDate) dateFilter.gte = filters.startDate;
    if (filters.endDate) dateFilter.lte = filters.endDate;
    where.date = dateFilter;
  } else if (filters?.year) {
    const { start, end } = getTaxYearRange(filters.year);
    where.date = { gte: start, lte: end };
  }

  if (filters?.vehicleType) {
    where.vehicleType = filters.vehicleType;
  }

  const logs = await db.mileageLog.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  return logs.map(serializeMileageLog);
}

export async function getMileageSummary(
  ownerId: string,
  taxYear?: number,
): Promise<MileageSummary> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const year = taxYear ?? getTaxYearForDate(new Date());
  const { start, end } = getTaxYearRange(year);

  const logs = await db.mileageLog.findMany({
    where: {
      businessId,
      date: { gte: start, lte: end },
    },
    orderBy: { date: "asc" },
  });

  let totalMiles = 0;
  let totalAmountPence = 0;
  const byVehicleType: Record<string, { miles: number; amountPence: number }> = {};

  for (const log of logs) {
    totalMiles += log.distanceMiles;
    totalAmountPence += Number(log.amountPence);

    const vt = log.vehicleType;
    if (!byVehicleType[vt]) {
      byVehicleType[vt] = { miles: 0, amountPence: 0 };
    }
    byVehicleType[vt].miles += log.distanceMiles;
    byVehicleType[vt].amountPence += Number(log.amountPence);
  }

  // YTD = current tax year if we're in it, otherwise full year
  const currentTaxYear = getTaxYearForDate(new Date());
  const ytdMiles = year === currentTaxYear ? totalMiles : 0;
  const ytdAmountPence = year === currentTaxYear ? totalAmountPence : 0;

  return {
    taxYear: year,
    totalMiles,
    totalAmountPence,
    byVehicleType,
    ytdMiles,
    ytdAmountPence,
  };
}

export async function getMileageYtd(ownerId: string): Promise<MileageSummary> {
  const currentTaxYear = getTaxYearForDate(new Date());
  return getMileageSummary(ownerId, currentTaxYear);
}

export async function exportMileageCsv(
  ownerId: string,
  taxYear: number,
): Promise<string> {
  const logs = await listMileageLogs(ownerId, { year: taxYear });

  const header = "Date,From,To,Purpose,Distance (miles),Rate (p/mile),Amount (£),Vehicle,Notes";
  const rows = logs.map((log) => {
    const amountGBP = (log.amountPence / 100).toFixed(2);
    const notes = log.notes ? `"${log.notes.replace(/"/g, '""')}"` : "";
    return [
      log.date.split("T")[0],
      `"${log.fromAddress.replace(/"/g, '""')}"`,
      `"${log.toAddress.replace(/"/g, '""')}"`,
      `"${log.purpose.replace(/"/g, '""')}"`,
      log.distanceMiles.toFixed(1),
      (log.ratePerMilePence / 100).toFixed(2),
      amountGBP,
      log.vehicleType,
      notes,
    ].join(",");
  });

  return [header, ...rows].join("\n");
}
