import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { parseMoneyToPositivePence } from "@/lib/import-engine/amount";
import { validateStatus, ASSET_STATUSES, DEPRECIATION_METHODS } from "@/lib/import-engine/validators";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const assetImportSchema = z.object({
  name: z.string().min(1, "Asset name is required"),
  description: z.string().optional().default(""),
  purchase_date: z.string().optional().default(""),
  cost: z.string().min(1, "Cost is required"),
  depreciation_method: z.string().optional().default(""),
  useful_life_months: z.string().optional().default(""),
  status: z.string().optional().default(""),
});

export type AssetImportRow = z.infer<typeof assetImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface AssetImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import assets from validated CSV rows.
 *
 * Deduplication: case-insensitive name + purchase date match.
 * Creates assets with depreciation settings for financial tracking.
 */
export async function importAssets(
  businessId: string,
  rows: Record<string, string>[],
): Promise<AssetImportResult> {
  // Resolve organizationId from business
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? "";

  // Load existing assets for dedup (name + purchaseDate)
  const existing = await db.asset.findMany({
    where: { businessId },
    select: { name: true, purchaseDate: true },
  });
  const existingKeys = new Set(
    existing.map((a) => {
      const dateKey = a.purchaseDate ? a.purchaseDate.toISOString().slice(0, 10) : "";
      return `${a.name.trim().toLowerCase()}|${dateKey}`;
    }),
  );

  const toCreate: {
    businessId: string;
    organizationId: string;
    name: string;
    description: string | null;
    purchaseDate: Date | null;
    purchaseCostPence: bigint;
    depreciationMethod: "STRAIGHT_LINE" | "REDUCING_BALANCE";
    usefulLifeMonths: number;
    status: "ACTIVE" | "RETIRED" | "DISPOSED";
  }[] = [];

  let skippedExisting = 0;
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const parsed = assetImportSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = parsed.data;

    // Parse cost
    const costPence = parseMoneyToPositivePence(data.cost);
    if (costPence === null || costPence <= 0) {
      errors.push({ row: rowNum, column: "cost", message: `"${data.cost}" is not a valid positive amount`, value: data.cost });
      continue;
    }

    // Parse purchase date (optional)
    let purchaseDate: Date | null = null;
    if (data.purchase_date) {
      const dateStr = parseDate(data.purchase_date);
      if (!dateStr) {
        errors.push({ row: rowNum, column: "purchase_date", message: `"${data.purchase_date}" is not a valid date`, value: data.purchase_date });
        continue;
      }
      purchaseDate = new Date(dateStr + "T00:00:00Z");
    }

    // Validate depreciation method
    let depreciationMethod: "STRAIGHT_LINE" | "REDUCING_BALANCE" = "STRAIGHT_LINE";
    if (data.depreciation_method) {
      const method = validateStatus(data.depreciation_method, DEPRECIATION_METHODS);
      if (method === "NONE") {
        depreciationMethod = "STRAIGHT_LINE"; // NONE maps to STRAIGHT_LINE for import
      } else if (method === "STRAIGHT_LINE" || method === "REDUCING_BALANCE") {
        depreciationMethod = method;
      } else {
        errors.push({
          row: rowNum,
          column: "depreciation_method",
          message: `Depreciation method must be one of: ${DEPRECIATION_METHODS.join(", ")}`,
          value: data.depreciation_method,
        });
        continue;
      }
    }

    // Parse useful life (optional, default 60 months)
    let usefulLifeMonths = 60;
    if (data.useful_life_months) {
      const months = parseInt(data.useful_life_months, 10);
      if (isNaN(months) || months < 0 || months > 600) {
        errors.push({ row: rowNum, column: "useful_life_months", message: "Useful life must be between 0 and 600 months", value: data.useful_life_months });
        continue;
      }
      usefulLifeMonths = months;
    }

    // Validate status
    let status: "ACTIVE" | "RETIRED" | "DISPOSED" = "ACTIVE";
    if (data.status) {
      const s = validateStatus(data.status, ASSET_STATUSES);
      if (s === "ACTIVE" || s === "RETIRED" || s === "DISPOSED") {
        status = s;
      } else {
        errors.push({
          row: rowNum,
          column: "status",
          message: `Status must be one of: ${ASSET_STATUSES.join(", ")}`,
          value: data.status,
        });
        continue;
      }
    }

    // Dedup check
    const dateKey = purchaseDate ? purchaseDate.toISOString().slice(0, 10) : "";
    const dedupKey = `${data.name.trim().toLowerCase()}|${dateKey}`;
    if (existingKeys.has(dedupKey)) {
      skippedExisting++;
      continue;
    }
    existingKeys.add(dedupKey);

    toCreate.push({
      businessId,
      organizationId,
      name: data.name.trim(),
      description: data.description?.trim() || null,
      purchaseDate,
      purchaseCostPence: BigInt(costPence),
      depreciationMethod,
      usefulLifeMonths,
      status,
    });
  }

  if (toCreate.length > 0) {
    await db.asset.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
