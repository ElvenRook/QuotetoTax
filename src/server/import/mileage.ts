import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { calculateMileageAmount, getMileageRateConfig, getTaxYearForDate, getTaxYearRange } from "@/server/mileage";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const mileageImportSchema = z.object({
  date: z.string().min(1, "Date is required"),
  from: z.string().min(1, "From address is required"),
  to: z.string().min(1, "To address is required"),
  purpose: z.string().min(1, "Purpose is required"),
  distance_miles: z.string().min(1, "Distance is required"),
  vehicle_type: z.string().optional().default("car"),
  rate_per_mile: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type MileageImportRow = z.infer<typeof mileageImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface MileageImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import mileage logs from validated CSV rows.
 *
 * Computes HMRC rates automatically based on vehicle type and
 * cumulative year-to-date miles. Rates are applied in date order
 * to correctly handle the 10,000 mile threshold for cars.
 */
export async function importMileage(
  businessId: string,
  ownerId: string,
  rows: Record<string, string>[],
): Promise<MileageImportResult> {
  // Resolve organizationId from business
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? "";

  // Load mileage rate config
  const config = await getMileageRateConfig(businessId);

  // Sort rows by date to correctly compute cumulative YTD miles
  const parsedRows: {
    rowNum: number;
    date: Date;
    fromAddress: string;
    toAddress: string;
    purpose: string;
    distanceMiles: number;
    vehicleType: string;
    notes: string;
  }[] = [];

  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const validated = mileageImportSchema.safeParse(row);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = validated.data;

    // Parse date
    const dateStr = parseDate(data.date);
    if (!dateStr) {
      errors.push({ row: rowNum, column: "date", message: `"${data.date}" is not a valid date`, value: data.date });
      continue;
    }
    const date = new Date(dateStr + "T00:00:00Z");

    // Parse distance
    const distance = parseFloat(data.distance_miles);
    if (isNaN(distance) || distance <= 0 || distance > 10_000) {
      errors.push({ row: rowNum, column: "distance_miles", message: `Distance must be between 0 and 10,000 miles`, value: data.distance_miles });
      continue;
    }

    // Validate vehicle type
    const vehicleType = (data.vehicle_type || "car").toLowerCase().trim();
    if (!["car", "motorcycle", "bicycle"].includes(vehicleType)) {
      errors.push({ row: rowNum, column: "vehicle_type", message: `Vehicle type must be car, motorcycle, or bicycle`, value: data.vehicle_type });
      continue;
    }

    parsedRows.push({
      rowNum,
      date,
      fromAddress: data.from.trim(),
      toAddress: data.to.trim(),
      purpose: data.purpose.trim(),
      distanceMiles: distance,
      vehicleType,
      notes: data.notes?.trim() || "",
    });
  }

  // Sort by date for correct YTD accumulation
  parsedRows.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Load existing mileage records for DB-level dedup (date + from + to + distance)
  const existingRecords = await db.mileageLog.findMany({
    where: { businessId },
    select: { date: true, fromAddress: true, toAddress: true, distanceMiles: true },
  });
  const existingKeys = new Set(
    existingRecords.map(
      (r) =>
        `${r.date.toISOString().slice(0, 10)}|${r.fromAddress.trim().toLowerCase()}|${r.toAddress.trim().toLowerCase()}|${r.distanceMiles}`,
    ),
  );

  // Track cumulative miles per vehicle type for rate calculation
  const ytdMilesByVehicle = new Map<string, number>();

  let skippedExisting = 0;
  const toCreate: {
    businessId: string;
    organizationId: string;
    date: Date;
    fromAddress: string;
    toAddress: string;
    purpose: string;
    distanceMiles: number;
    ratePerMilePence: number;
    amountPence: bigint;
    vehicleType: string;
    notes: string | null;
  }[] = [];

  for (const parsed of parsedRows) {
    // Check DB-level dedup
    const dedupKey = `${parsed.date.toISOString().slice(0, 10)}|${parsed.fromAddress.trim().toLowerCase()}|${parsed.toAddress.trim().toLowerCase()}|${parsed.distanceMiles}`;
    if (existingKeys.has(dedupKey)) {
      skippedExisting++;
      continue;
    }

    const taxYear = getTaxYearForDate(parsed.date);
    const vehicleKey = `${parsed.vehicleType}_${taxYear}`;

    // Get YTD miles for this vehicle type in this tax year
    if (!ytdMilesByVehicle.has(vehicleKey)) {
      const { start, end } = getTaxYearRange(taxYear);
      const result = await db.mileageLog.aggregate({
        where: {
          businessId,
          vehicleType: parsed.vehicleType,
          date: { gte: start, lte: end },
        },
        _sum: { distanceMiles: true },
      });
      ytdMilesByVehicle.set(vehicleKey, result._sum.distanceMiles ?? 0);
    }
    const previousMiles = ytdMilesByVehicle.get(vehicleKey)!;

    // Calculate HMRC rate
    const { ratePerMilePence, amountPence } = calculateMileageAmount(
      parsed.distanceMiles,
      parsed.vehicleType,
      previousMiles,
      config,
    );

    // Update cumulative miles
    ytdMilesByVehicle.set(vehicleKey, previousMiles + parsed.distanceMiles);

    toCreate.push({
      businessId,
      organizationId,
      date: parsed.date,
      fromAddress: parsed.fromAddress,
      toAddress: parsed.toAddress,
      purpose: parsed.purpose,
      distanceMiles: parsed.distanceMiles,
      ratePerMilePence,
      amountPence: BigInt(amountPence),
      vehicleType: parsed.vehicleType,
      notes: parsed.notes || null,
    });
  }

  if (toCreate.length > 0) {
    await db.mileageLog.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
