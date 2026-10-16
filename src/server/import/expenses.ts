import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { parseMoneyToPositivePence } from "@/lib/import-engine/amount";
import { getHmrcCategories, ensureTaxQuartersForYear } from "@/server/tax-quarters";
import { parseVatRateToBp } from "@/lib/csv-expenses";
import { vatComponentOfGrossPence } from "@/lib/calc/vat-rules";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const expenseImportSchema = z.object({
  date: z.string().min(1, "Date is required"),
  description: z.string().min(1, "Description is required"),
  amount: z.string().min(1, "Amount is required"),
  category: z.string().optional().default(""),
  // Optional VAT rate cell ("20", "20%", "5"). amount is the GROSS total.
  vat_rate: z.string().optional().default(""),
});

export type ExpenseImportRow = z.infer<typeof expenseImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface ExpenseImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import expenses from validated CSV rows.
 *
 * Maps HMRC category names to category IDs and determines the correct
 * tax quarter for each expense date. Ensures tax quarters exist before
 * creating expenses.
 *
 * Deduplication: date + description + amount (exact match within file).
 */
export async function importExpenses(
  businessId: string,
  ownerId: string,
  rows: Record<string, string>[],
): Promise<ExpenseImportResult> {
  // Pre-load HMRC categories for name → ID mapping
  const hmrcCategories = await getHmrcCategories();
  const categoryByName = new Map(
    hmrcCategories.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );
  // Also map by code (e.g. "travel") for convenience
  const categoryByCode = new Map(
    hmrcCategories.map((c) => [c.code.trim().toLowerCase(), c.id]),
  );

  // Pre-load existing expenses for dedup
  const existingExpenses = await db.businessExpense.findMany({
    where: { businessId },
    select: { date: true, description: true, amountPence: true },
  });
  const existingKeys = new Set(
    existingExpenses.map(
      (e) =>
        `${e.date.toISOString().slice(0, 10)}|${e.description.trim().toLowerCase()}|${e.amountPence.toString()}`,
    ),
  );

  // Ensure tax quarters exist for all years we'll need
  const yearsNeeded = new Set<number>();
  const parsedRows: {
    rowNum: number;
    date: Date;
    description: string;
    amountPence: bigint;
    vatRateBp: number | null;
    vatAmountPence: bigint | null;
    isVatReclaimable: boolean;
    hmrcCategoryId: string;
    taxYear: number;
  }[] = [];

  const errors: RowError[] = [];
  let skippedExisting = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const validated = expenseImportSchema.safeParse(row);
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

    // Parse amount
    const amountPence = parseMoneyToPositivePence(data.amount);
    if (amountPence === null || amountPence <= 0) {
      errors.push({ row: rowNum, column: "amount", message: `"${data.amount}" is not a valid positive amount`, value: data.amount });
      continue;
    }

    // Resolve HMRC category
    let hmrcCategoryId: string | null = null;
    if (data.category) {
      const catKey = data.category.trim().toLowerCase();
      hmrcCategoryId = categoryByName.get(catKey) ?? categoryByCode.get(catKey) ?? null;

      // Fuzzy match: check if any category name contains the input
      if (!hmrcCategoryId) {
        for (const [name, id] of categoryByName) {
          if (name.includes(catKey) || catKey.includes(name)) {
            hmrcCategoryId = id;
            break;
          }
        }
      }

      if (!hmrcCategoryId) {
        errors.push({
          row: rowNum,
          column: "category",
          message: `Unknown HMRC category: "${data.category}"`,
          value: data.category,
        });
        continue;
      }
    } else {
      // Default to "General expenses" if no category provided
      hmrcCategoryId = categoryByName.get("general expenses") ?? categoryByCode.get("general") ?? null;
      if (!hmrcCategoryId && hmrcCategories.length > 0) {
        // Fallback to first category
        hmrcCategoryId = hmrcCategories[0].id;
      }
      if (!hmrcCategoryId) {
        errors.push({ row: rowNum, column: "category", message: "No HMRC categories found in the system", value: "" });
        continue;
      }
    }

    // Determine tax year from date
    const taxYear = getTaxYearForDateForExpense(date);
    yearsNeeded.add(taxYear);

    // VAT (optional): amount is the GROSS total, so the VAT component is
    // derived from the rate. A rate cell present ⇒ reclaimable input VAT.
    let vatRateBp: number | null = null;
    let vatAmountPence: bigint | null = null;
    let isVatReclaimable = false;
    if (data.vat_rate.trim()) {
      const bp = parseVatRateToBp(data.vat_rate);
      if (bp === null) {
        errors.push({
          row: rowNum,
          column: "vat_rate",
          message: `"${data.vat_rate}" is not a valid VAT rate (e.g. 20 or 20%)`,
          value: data.vat_rate,
        });
        continue;
      }
      vatRateBp = bp;
      if (bp > 0) {
        vatAmountPence = BigInt(vatComponentOfGrossPence(amountPence, bp));
        isVatReclaimable = true;
      }
    }

    // Dedup check
    const dedupKey = `${dateStr}|${data.description.trim().toLowerCase()}|${amountPence.toString()}`;
    if (existingKeys.has(dedupKey)) {
      skippedExisting++;
      continue;
    }
    existingKeys.add(dedupKey);

    parsedRows.push({
      rowNum,
      date,
      description: data.description.trim(),
      amountPence: BigInt(amountPence),
      vatRateBp,
      vatAmountPence,
      isVatReclaimable,
      hmrcCategoryId,
      taxYear,
    });
  }

  // Ensure tax quarters exist for all needed years
  for (const year of yearsNeeded) {
    await ensureTaxQuartersForYear(ownerId, businessId, year);
  }

  // Load tax quarters for mapping date → quarter
  const allQuarters = await db.taxQuarter.findMany({
    where: { businessId },
    select: { id: true, businessId: true, taxYear: true, quarter: true, startDate: true, endDate: true, status: true },
  });

  // Build a lookup: for a given date, find the matching quarter
  function findQuarterForDate(date: Date, taxYear: number): string | null {
    const quarter = allQuarters.find(
      (q) =>
        q.businessId === businessId &&
        q.taxYear === taxYear &&
        date >= q.startDate &&
        date <= q.endDate &&
        q.status !== "CLOSED" &&
        q.status !== "SUBMITTED",
    );
    return quarter?.id ?? null;
  }

  // Create expenses
  const toCreate: {
    businessId: string;
    taxQuarterId: string;
    hmrcCategoryId: string;
    date: Date;
    description: string;
    amountPence: bigint;
    vatRateBp: number | null;
    vatAmountPence: bigint | null;
    isVatReclaimable: boolean;
  }[] = [];

  for (const parsed of parsedRows) {
    const quarterId = findQuarterForDate(parsed.date, parsed.taxYear);
    if (!quarterId) {
      errors.push({
        row: parsed.rowNum,
        column: "date",
        message: `No open tax quarter found for date ${parsed.date.toISOString().slice(0, 10)}`,
        value: parsed.date.toISOString().slice(0, 10),
      });
      continue;
    }

    toCreate.push({
      businessId,
      taxQuarterId: quarterId,
      hmrcCategoryId: parsed.hmrcCategoryId,
      date: parsed.date,
      description: parsed.description,
      amountPence: parsed.amountPence,
      vatRateBp: parsed.vatRateBp,
      vatAmountPence: parsed.vatAmountPence,
      isVatReclaimable: parsed.isVatReclaimable,
    });
  }

  if (toCreate.length > 0) {
    await db.businessExpense.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}

// ---------------------------------------------------------------------------
// UK tax year helper (6 April → 5 April)
// ---------------------------------------------------------------------------

function getTaxYearForDateForExpense(date: Date): number {
  const month = date.getUTCMonth(); // 0-indexed
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  // UK tax year: 6 April → 5 April
  return month < 3 || (month === 3 && day < 6) ? year - 1 : year;
}
