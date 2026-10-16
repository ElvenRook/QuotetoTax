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
import { turnoverAmountPence, expenseDeductiblePence, reclaimableExpenseVatPence } from "@/lib/calc/vat-rules";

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

  /**
   * Net VAT for the quarter (VAT-registered, cash basis only): positive =
   * owed to HMRC (treated as a box-30 style expense), negative = repayment
   * (other business income). 0 for accruals or unregistered businesses.
   */
  vatAdjustmentPence: number;

  /** Expenses broken down by HMRC category. */
  expenseCategories: HmrcCategoryTotal[];
  /** Total expenses across all categories. */
  totalExpensesPence: number;
  /** Number of individual expense items. */
  expenseCount: number;

  /** Net = income − expenses − net VAT. */
  netPence: number;
}

export interface YearToDateSummary {
  taxYear: number;
  quarters: QuarterSummary[];
  /** Cumulative income across all quarters in this tax year. */
  totalIncomePence: number;
  /** Cumulative expenses across all quarters. */
  totalExpensesPence: number;
  /** Cumulative net VAT position across all quarters. */
  totalVatAdjustmentPence: number;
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
 * Batched loader for one or more quarters of the same tax year.
 *
 * Fetches everything in at most 6 queries (invoices, credit notes, category
 * mappings, tax quarters, quotation line items, expenses) and assembles the
 * per-quarter summaries in JS. The previous implementation issued one
 * quotationLineItem query per invoice (N+1) inside a 4-quarter loop — ~85
 * sequential round trips against a remote Postgres, which timed out the
 * cross-browser e2e suite on CI runners.
 */
async function loadQuarterSummaries(
  businessId: string,
  taxYear: number,
  quarters: Array<{ quarter: number; startDate: Date; endDate: Date; deadline: Date }>,
  accountingMethod: string,
): Promise<QuarterSummary[]> {
  const rangeStart = new Date(Math.min(...quarters.map((q) => q.startDate.getTime())));
  const rangeEnd = new Date(Math.max(...quarters.map((q) => q.endDate.getTime())));
  const dateFilter = { gte: rangeStart, lte: rangeEnd };
  const isCash = accountingMethod === "cash";

  const [invoices, creditNotes, mappings, taxQuarters, settings] = await Promise.all([
    db.invoice.findMany({
      where: {
        businessId,
        type: "INVOICE",
        status: { notIn: ["VOID", "DRAFT"] },
        ...(isCash ? { paidAt: dateFilter } : { issuedAt: dateFilter }),
      },
      select: { grandTotalPence: true, vatAmountPence: true, sourceQuotationId: true, paidAt: true, issuedAt: true },
    }),
    // Credit notes are always dated by issue: they can only be raised
    // against already-PAID invoices and payments cannot be recorded against
    // them, so paidAt filtering silently dropped every credit note under
    // the cash basis (same fix as buildSelfAssessment).
    db.invoice.findMany({
      where: {
        businessId,
        type: "CREDIT_NOTE",
        status: { notIn: ["VOID"] },
        issuedAt: dateFilter,
      },
      select: { grandTotalPence: true, vatAmountPence: true, paidAt: true, issuedAt: true },
    }),
    db.lineItemCategoryMapping.findMany({
      where: { businessId },
      select: { lineItemCategoryId: true, hmrcCategoryId: true },
    }),
    db.taxQuarter.findMany({
      where: { businessId, taxYear, quarter: { in: quarters.map((q) => q.quarter) } },
      select: { id: true, quarter: true, status: true },
    }),
    db.businessSettings.findUnique({
      where: { businessId },
      select: { isVatRegistered: true },
    }),
  ]);

  const isVatRegistered = settings?.isVatRegistered ?? false;
  const computeVatAdj = isCash && isVatRegistered;

  // Supplier bills feed the input side of the net-VAT adjustment (tax-point
  // date = issue date, independent of the income-tax basis).
  const bills = computeVatAdj
    ? await db.supplierBill.findMany({
        where: {
          businessId,
          status: { in: ["RECEIVED", "VERIFIED", "PAID"] },
          dateIssued: dateFilter,
        },
        select: { vatAmountPence: true, dateIssued: true },
      })
    : [];

  const sourceIds = [
    ...new Set(invoices.map((inv) => inv.sourceQuotationId).filter((id): id is string => !!id)),
  ];
  const lineItems = sourceIds.length
    ? await db.quotationLineItem.findMany({
        where: { quotationId: { in: sourceIds } },
        select: { quotationId: true, category: true, totalPence: true },
      })
    : [];
  const lineItemsByQuotation = new Map<
    string,
    Array<{ category: string; totalPence: number | null }>
  >();
  for (const li of lineItems) {
    const arr = lineItemsByQuotation.get(li.quotationId) ?? [];
    arr.push({
      category: li.category,
      totalPence: li.totalPence !== null ? Number(li.totalPence) : null,
    });
    lineItemsByQuotation.set(li.quotationId, arr);
  }

  const taxQuarterByNumber = new Map(taxQuarters.map((t) => [t.quarter, t]));
  const taxQuarterIds = taxQuarters.map((t) => t.id);
  const allExpenses = taxQuarterIds.length
    ? await db.businessExpense.findMany({
        where: { taxQuarterId: { in: taxQuarterIds } },
        include: { hmrcCategory: { select: { id: true, name: true, code: true } } },
      })
    : [];
  const expensesByQuarterId = new Map<string, typeof allExpenses>();
  for (const exp of allExpenses) {
    const arr = expensesByQuarterId.get(exp.taxQuarterId) ?? [];
    arr.push(exp);
    expensesByQuarterId.set(exp.taxQuarterId, arr);
  }

  const inQuarter = (date: Date | null | undefined, q: { startDate: Date; endDate: Date }) =>
    !!date && date >= q.startDate && date <= q.endDate;

  const summaries: QuarterSummary[] = [];

  for (const q of quarters) {
    // Invoices: dated by the accounting basis. Credit notes: always issuedAt.
    const qInvoices = invoices.filter((inv) =>
      inQuarter(isCash ? inv.paidAt : inv.issuedAt, q),
    );
    const qCreditNotes = creditNotes.filter((cn) => inQuarter(cn.issuedAt, q));

    // For each invoice, try to get the source quotation line items for distribution
    const invoiceDistros: Array<Array<{ hmrcCategoryId: string | null; amountPence: number }>> = [];
    for (const inv of qInvoices) {
      const lineItems = inv.sourceQuotationId
        ? (lineItemsByQuotation.get(inv.sourceQuotationId) ?? [])
        : [];
      const total = turnoverAmountPence(inv, accountingMethod);
      if (total > 0) {
        invoiceDistros.push(distributeInvoiceIncome(total, lineItems, mappings));
      }
    }

    // Merge income distributions
    const incomeByCategory = mergeCategoryDistributions(invoiceDistros);
    const incomePence = incomeByCategory.reduce((s, c) => s + c.amountPence, 0);

    // Subtract credit notes (same basis-aware amount as invoices)
    const creditNoteTotal = qCreditNotes.reduce(
      (sum, cn) => sum + turnoverAmountPence(cn, accountingMethod),
      0,
    );
    const netIncome = incomePence - creditNoteTotal;

    const taxQuarter = taxQuarterByNumber.get(q.quarter);
    let expenseCategories: HmrcCategoryTotal[] = [];
    let totalExpensesPence = 0;
    let expenseCount = 0;
    let quarterStatus = "OPEN";

    if (taxQuarter) {
      quarterStatus = taxQuarter.status;
      const quarterExpenses = expensesByQuarterId.get(taxQuarter.id) ?? [];

      expenseCount = quarterExpenses.length;

      // Aggregate expenses by HMRC category using the basis-aware
      // deductible amount (cash: gross; accruals: net of recoverable VAT).
      const expByCategory = new Map<string, { name: string; code: string; amount: number }>();
      for (const exp of quarterExpenses) {
        const catId = exp.hmrcCategoryId;
        const existing = expByCategory.get(catId);
        const amt = expenseDeductiblePence(exp, accountingMethod);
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

    // Net VAT for the quarter (VAT-registered, cash basis only). Output =
    // sales VAT less credit-note VAT; input = supplier-bill VAT plus
    // reclaimable expense VAT. Mirrors the SA box-30 treatment per quarter.
    let vatAdjustmentPence = 0;
    if (computeVatAdj) {
      const outputVat =
        qInvoices.reduce((s, inv) => s + Number(inv.vatAmountPence ?? 0), 0) -
        qCreditNotes.reduce((s, cn) => s + Number(cn.vatAmountPence ?? 0), 0);
      const billVat = bills
        .filter((b) => inQuarter(b.dateIssued, q))
        .reduce((s, b) => s + Number(b.vatAmountPence ?? 0), 0);
      const expenseVat = (taxQuarter
        ? (expensesByQuarterId.get(taxQuarter.id) ?? [])
        : []
      ).reduce((s, exp) => s + reclaimableExpenseVatPence(exp), 0);
      vatAdjustmentPence = outputVat - billVat - expenseVat;
    }

    summaries.push({
      taxYear,
      quarter: q.quarter,
      startDate: q.startDate.toISOString(),
      endDate: q.endDate.toISOString(),
      deadline: q.deadline.toISOString(),
      status: quarterStatus,
      incomePence: netIncome,
      invoiceCount: qInvoices.length,
      vatAdjustmentPence,
      expenseCategories,
      totalExpensesPence,
      expenseCount,
      netPence: netIncome - totalExpensesPence - vatAdjustmentPence,
    });
  }

  return summaries;
}

/**
 * Build a QuarterSummary for a single tax quarter by querying the DB.
 */
export async function buildQuarterSummary(
  businessId: string,
  taxYear: number,
  quarter: number,
  accountingMethod: string,
): Promise<QuarterSummary> {
  const q = quarterDefinitions(taxYear)[quarter - 1];
  if (!q) throw new Error(`Invalid quarter ${quarter} for tax year ${taxYear}`);

  const summaries = await loadQuarterSummaries(businessId, taxYear, [q], accountingMethod);
  return summaries[0];
}

/**
 * Build a full year-to-date summary across all 4 quarters.
 */
export async function buildYearToDateSummary(
  businessId: string,
  taxYear: number,
  accountingMethod: string,
): Promise<YearToDateSummary> {
  const quarterSummaries = await loadQuarterSummaries(
    businessId,
    taxYear,
    quarterDefinitions(taxYear),
    accountingMethod,
  );

  const totalIncomePence = quarterSummaries.reduce((s, qs) => s + qs.incomePence, 0);
  const totalExpensesPence = quarterSummaries.reduce((s, qs) => s + qs.totalExpensesPence, 0);
  const totalVatAdjustmentPence = quarterSummaries.reduce((s, qs) => s + qs.vatAdjustmentPence, 0);

  return {
    taxYear,
    quarters: quarterSummaries,
    totalIncomePence,
    totalExpensesPence,
    totalVatAdjustmentPence,
    totalNetPence: totalIncomePence - totalExpensesPence - totalVatAdjustmentPence,
  };
}
