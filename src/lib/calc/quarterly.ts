import "server-only";

/**
 * Quarterly aggregation engine for HMRC MTD bridging.
 *
 * Computes income and expense totals per tax quarter, with year-to-date
 * cumulative totals. Supports both cash basis (paidAt) and accruals basis
 * (issuedAt) accounting methods.
 *
 * Income is reported as a single total per quarter because InvoiceLineItem
 * does not carry a category.  Expenses are broken down by HMRC expense
 * category via the LineItemCategoryMapping and BusinessExpense tables.
 *
 * All amounts are integer pence — no floats.
 */
import { db } from "@/server/db";
import { quarterDefinitions } from "@/server/tax-quarters";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface HmrcCategoryTotal {
  hmrcCategoryId: string;
  hmrcCategoryName: string;
  hmrcCategoryCode: string;
  amountPence: number;
}

export interface QuarterSummary {
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: string;

  /** Total income for this quarter (pence). Negative = credit notes exceed invoices. */
  incomePence: number;
  /** Number of invoices contributing to income. */
  invoiceCount: number;

  /** Expenses broken down by HMRC category. */
  expenseCategories: HmrcCategoryTotal[];
  /** Total expenses across all categories. */
  totalExpensesPence: number;
  /** Number of individual expense items. */
  expenseCount: number;

  /** Net = income − expenses. */
  netPence: number;
}

export interface YearToDateSummary {
  taxYear: number;
  quarters: QuarterSummary[];
  /** Cumulative income across all quarters in this tax year. */
  totalIncomePence: number;
  /** Cumulative expenses across all quarters. */
  totalExpensesPence: number;
  /** Cumulative net. */
  totalNetPence: number;
}

// ---------------------------------------------------------------------------
// Pure aggregation helpers (testable without DB)
// ---------------------------------------------------------------------------

/**
 * Distribute a single invoice's total across HMRC categories using the
 * quotation line item breakdown (if available).  Returns an array of
 * { hmrcCategoryId, amountPence } entries.
 *
 * When the invoice has no source quotation or the quotation has no matching
 * category mappings, the entire amount is assigned to a fallback bucket
 * (null hmrcCategoryId = "uncategorised income").
 */
export function distributeInvoiceIncome(
  invoiceTotalPence: number,
  quotationLineItems: Array<{ category: string; totalPence: number | null }>,
  categoryMappings: Array<{ lineItemCategoryId: string; hmrcCategoryId: string }>,
): Array<{ hmrcCategoryId: string | null; amountPence: number }> {
  if (quotationLineItems.length === 0) {
    return [{ hmrcCategoryId: null, amountPence: invoiceTotalPence }];
  }

  // Build a lookup from LineItemCategory → HMRC category
  const mappingLookup = new Map<string, string>();
  for (const m of categoryMappings) {
    mappingLookup.set(m.lineItemCategoryId, m.hmrcCategoryId);
  }

  // Sum the quotation line item totals (only confirmed items with totals)
  const lineTotal = quotationLineItems.reduce(
    (sum, li) => sum + (li.totalPence ?? 0),
    0,
  );

  if (lineTotal <= 0) {
    return [{ hmrcCategoryId: null, amountPence: invoiceTotalPence }];
  }

  // Distribute the invoice total proportionally across HMRC categories
  const bucketMap = new Map<string, number>(); // hmrcCategoryId → accumulated pence
  let uncategorised = 0;

  for (const li of quotationLineItems) {
    const liTotal = li.totalPence ?? 0;
    if (liTotal <= 0) continue;

    const proportion = liTotal / lineTotal;
    const allocated = Math.round(invoiceTotalPence * proportion);
    const hmrcId = mappingLookup.get(li.category) ?? null;

    if (hmrcId) {
      bucketMap.set(hmrcId, (bucketMap.get(hmrcId) ?? 0) + allocated);
    } else {
      uncategorised += allocated;
    }
  }

  // Handle rounding remainder — add to the largest bucket or uncategorised
  const distributed = Array.from(bucketMap.entries()).reduce(
    (sum, [, v]) => sum + v,
    0,
  );
  const remainder = invoiceTotalPence - distributed - uncategorised;
  if (remainder !== 0) {
    if (bucketMap.size > 0) {
      // Add remainder to the largest bucket
      const largest = [...bucketMap.entries()].sort((a, b) => b[1] - a[1])[0];
      bucketMap.set(largest[0], largest[1] + remainder);
    } else {
      uncategorised += remainder;
    }
  }

  const result: Array<{ hmrcCategoryId: string | null; amountPence: number }> = [];
  for (const [hmrcId, amount] of bucketMap) {
    if (amount > 0) result.push({ hmrcCategoryId: hmrcId, amountPence: amount });
  }
  if (uncategorised > 0) {
    result.push({ hmrcCategoryId: null, amountPence: uncategorised });
  }
  return result;
}

/**
 * Merge multiple per-invoice category distributions into a single aggregated
 * list of { hmrcCategoryId, amountPence }.
 */
export function mergeCategoryDistributions(
  distributions: Array<Array<{ hmrcCategoryId: string | null; amountPence: number }>>,
): HmrcCategoryTotal[] {
  const merged = new Map<string, number>(); // key = hmrcCategoryId ?? "uncategorised"

  for (const dist of distributions) {
    for (const entry of dist) {
      const key = entry.hmrcCategoryId ?? "__uncategorised__";
      merged.set(key, (merged.get(key) ?? 0) + entry.amountPence);
    }
  }

  return [...merged.entries()]
    .filter(([, v]) => v > 0)
    .map(([key, amountPence]) => ({
      hmrcCategoryId: key === "__uncategorised__" ? "" : key,
      hmrcCategoryName: key === "__uncategorised__" ? "Uncategorised income" : "",
      hmrcCategoryCode: key === "__uncategorised__" ? "uncategorised" : "",
      amountPence,
    }));
}

// ---------------------------------------------------------------------------
// DB-backed aggregation
// ---------------------------------------------------------------------------

/**
 * Build a QuarterSummary for a single tax quarter by querying the DB.
 */
export async function buildQuarterSummary(
  businessId: string,
  taxYear: number,
  quarter: number,
  accountingMethod: string,
): Promise<QuarterSummary> {
  const quarters = quarterDefinitions(taxYear);
  const q = quarters[quarter - 1];
  if (!q) throw new Error(`Invalid quarter ${quarter} for tax year ${taxYear}`);

  // Determine the date field to use for income
  const dateField = accountingMethod === "cash" ? "paidAt" : "issuedAt";

  // Query invoices in this quarter
  const invoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { notIn: ["VOID", "DRAFT"] },
      [dateField]: { gte: q.startDate, lte: q.endDate },
    },
    select: {
      id: true,
      grandTotalPence: true,
      netSubtotalPence: true,
      vatAmountPence: true,
      sourceQuotationId: true,
    },
  });

  // Query credit notes in this quarter (reduce income)
  const creditNotes = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { notIn: ["VOID"] },
      [dateField]: { gte: q.startDate, lte: q.endDate },
    },
    select: {
      id: true,
      grandTotalPence: true,
    },
  });

  // Query category mappings for this business
  const mappings = await db.lineItemCategoryMapping.findMany({
    where: { businessId },
    select: { lineItemCategoryId: true, hmrcCategoryId: true },
  });

  // For each invoice, try to get the source quotation line items for distribution
  const invoiceDistros: Array<Array<{ hmrcCategoryId: string | null; amountPence: number }>> = [];

  for (const inv of invoices) {
    let lineItems: Array<{ category: string; totalPence: number | null }> = [];

    if (inv.sourceQuotationId) {
      const qItems = await db.quotationLineItem.findMany({
        where: { quotationId: inv.sourceQuotationId },
        select: { category: true, totalPence: true },
      });
      lineItems = qItems.map((li) => ({
        category: li.category,
        totalPence: li.totalPence !== null ? Number(li.totalPence) : null,
      }));
    }

    const total = Number(inv.grandTotalPence ?? 0);
    if (total > 0) {
      invoiceDistros.push(distributeInvoiceIncome(total, lineItems, mappings));
    }
  }

  // Merge income distributions
  const incomeByCategory = mergeCategoryDistributions(invoiceDistros);
  const incomePence = incomeByCategory.reduce((s, c) => s + c.amountPence, 0);

  // Subtract credit notes
  const creditNoteTotal = creditNotes.reduce(
    (sum, cn) => sum + Number(cn.grandTotalPence ?? 0),
    0,
  );
  const netIncome = incomePence - creditNoteTotal;

  // Query expenses for this quarter via the TaxQuarter record
  const taxQuarter = await db.taxQuarter.findFirst({
    where: { businessId, taxYear, quarter },
    select: { id: true, status: true },
  });

  let expenseCategories: HmrcCategoryTotal[] = [];
  let totalExpensesPence = 0;
  let expenseCount = 0;
  let quarterStatus = "OPEN";

  if (taxQuarter) {
    quarterStatus = taxQuarter.status;
    const quarterExpenses = await db.businessExpense.findMany({
      where: { taxQuarterId: taxQuarter.id },
      include: { hmrcCategory: { select: { id: true, name: true, code: true } } },
    });

    expenseCount = quarterExpenses.length;

    // Aggregate expenses by HMRC category
    const expByCategory = new Map<string, { name: string; code: string; amount: number }>();
    for (const exp of quarterExpenses) {
      const catId = exp.hmrcCategoryId;
      const existing = expByCategory.get(catId);
      const amt = Number(exp.amountPence);
      if (existing) {
        existing.amount += amt;
      } else {
        expByCategory.set(catId, {
          name: exp.hmrcCategory.name,
          code: exp.hmrcCategory.code,
          amount: amt,
        });
      }
    }

    expenseCategories = [...expByCategory.entries()].map(([catId, data]) => ({
      hmrcCategoryId: catId,
      hmrcCategoryName: data.name,
      hmrcCategoryCode: data.code,
      amountPence: data.amount,
    }));
    totalExpensesPence = expenseCategories.reduce((s, c) => s + c.amountPence, 0);
  }

  return {
    taxYear,
    quarter,
    startDate: q.startDate.toISOString(),
    endDate: q.endDate.toISOString(),
    deadline: q.deadline.toISOString(),
    status: quarterStatus,
    incomePence: netIncome,
    invoiceCount: invoices.length,
    expenseCategories,
    totalExpensesPence,
    expenseCount,
    netPence: netIncome - totalExpensesPence,
  };
}

/**
 * Build a full year-to-date summary across all 4 quarters.
 */
export async function buildYearToDateSummary(
  businessId: string,
  taxYear: number,
  accountingMethod: string,
): Promise<YearToDateSummary> {
  const quarterSummaries: QuarterSummary[] = [];

  for (let q = 1; q <= 4; q++) {
    const summary = await buildQuarterSummary(businessId, taxYear, q, accountingMethod);
    quarterSummaries.push(summary);
  }

  const totalIncomePence = quarterSummaries.reduce((s, qs) => s + qs.incomePence, 0);
  const totalExpensesPence = quarterSummaries.reduce((s, qs) => s + qs.totalExpensesPence, 0);

  return {
    taxYear,
    quarters: quarterSummaries,
    totalIncomePence,
    totalExpensesPence,
    totalNetPence: totalIncomePence - totalExpensesPence,
  };
}
