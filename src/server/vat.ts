import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { csvEscape } from "@/lib/csv";

// ---------------------------------------------------------------------------
// VAT Computation
//
// This module aggregates sales (invoices issued) and purchases (supplier bills
// + credit notes) by VAT rate across a date range, computes VAT due and
// reclaimable, and stores the result as a VatComputation record.
//
// Money convention: all amounts in integer pence. Rates in basis points.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface VatRateBreakdown {
  vatRateBp: number;
  totalNetPence: number;
  totalVatPence: number;
  transactionCount: number;
}

export interface VatComputationDto {
  id: string;
  businessId: string;
  periodStart: string;
  periodEnd: string;
  totalSalesPence: number;
  totalPurchasesPence: number;
  vatDuePence: number;
  vatReclaimedPence: number;
  netVatDuePence: number;
  salesBreakdown: VatRateBreakdown[];
  purchasesBreakdown: VatRateBreakdown[];
  computedAt: string;
}

export interface VatTransactionDto {
  id: string;
  computationId: string;
  invoiceId: string | null;
  supplierBillId: string | null;
  type: "SALES" | "PURCHASES";
  amountPence: number;
  vatAmountPence: number;
  vatRateBp: number;
  date: string;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function parseBreakdownJson(json: string): VatRateBreakdown[] {
  try {
    return JSON.parse(json) as VatRateBreakdown[];
  } catch {
    return [];
  }
}

function serializeVatComputation(row: {
  id: string;
  businessId: string;
  periodStart: Date;
  periodEnd: Date;
  totalSalesPence: bigint;
  totalPurchasesPence: bigint;
  vatDuePence: bigint;
  vatReclaimedPence: bigint;
  netVatDuePence: bigint;
  salesBreakdownJson: string;
  purchasesBreakdownJson: string;
  computedAt: Date;
}): VatComputationDto {
  return {
    id: row.id,
    businessId: row.businessId,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    totalSalesPence: Number(row.totalSalesPence),
    totalPurchasesPence: Number(row.totalPurchasesPence),
    vatDuePence: Number(row.vatDuePence),
    vatReclaimedPence: Number(row.vatReclaimedPence),
    netVatDuePence: Number(row.netVatDuePence),
    salesBreakdown: parseBreakdownJson(row.salesBreakdownJson),
    purchasesBreakdown: parseBreakdownJson(row.purchasesBreakdownJson),
    computedAt: row.computedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Helpers — aggregation
// ---------------------------------------------------------------------------

/**
 * Aggregate confirmed invoice line items by VAT rate (sales-side).
 */
async function aggregateSalesByVatRate(
  businessId: string,
  startDate: Date,
  endDate: Date,
): Promise<{ breakdown: VatRateBreakdown[]; totalNetPence: number; totalVatPence: number }> {
  const invoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: startDate, lte: endDate },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: { vatRateBp: true, subtotalPence: true },
      },
    },
  });

  const byRate: Record<number, { totalNetPence: number; totalVatPence: number; count: number }> = {};
  let totalNetPence = 0;
  let totalVatPence = 0;

  for (const inv of invoices) {
    for (const li of inv.lineItems) {
      const net = Number(li.subtotalPence ?? 0);
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      totalNetPence += net;
      totalVatPence += vat;

      if (!byRate[li.vatRateBp]) {
        byRate[li.vatRateBp] = { totalNetPence: 0, totalVatPence: 0, count: 0 };
      }
      byRate[li.vatRateBp].totalNetPence += net;
      byRate[li.vatRateBp].totalVatPence += vat;
      byRate[li.vatRateBp].count += 1;
    }
  }

  const breakdown: VatRateBreakdown[] = Object.entries(byRate)
    .map(([rate, data]) => ({
      vatRateBp: Number(rate),
      totalNetPence: data.totalNetPence,
      totalVatPence: data.totalVatPence,
      transactionCount: data.count,
    }))
    .sort((a, b) => a.vatRateBp - b.vatRateBp);

  return { breakdown, totalNetPence, totalVatPence };
}

/**
 * Aggregate supplier bills by VAT rate (purchase-side).
 * Also includes credit notes (negated) and reclaimable input VAT on
 * recorded expenses (receipted purchases) for completeness — one
 * definition of input VAT shared by the VAT page, the VAT return CSV
 * and Self Assessment box 30/16.
 */
async function aggregatePurchasesByVatRate(
  businessId: string,
  startDate: Date,
  endDate: Date,
): Promise<{ breakdown: VatRateBreakdown[]; totalNetPence: number; totalVatPence: number }> {
  // Supplier bills in RECEIVED, VERIFIED, or PAID status
  const bills = await db.supplierBill.findMany({
    where: {
      businessId,
      status: { in: ["RECEIVED", "VERIFIED", "PAID"] },
      dateIssued: { gte: startDate, lte: endDate },
    },
    include: {
      lineItems: true,
    },
  });

  // Credit notes (negated)
  const creditNotes = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: startDate, lte: endDate },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: { vatRateBp: true, subtotalPence: true },
      },
    },
  });

  // Reclaimable input VAT on recorded expenses (BusinessExpense rows).
  // Only reclaimable rows carry input tax into the return; non-VAT and
  // non-reclaimable expenses are invisible here.
  const expenses = await db.businessExpense.findMany({
    where: {
      businessId,
      isVatReclaimable: true,
      vatAmountPence: { not: null },
      date: { gte: startDate, lte: endDate },
    },
    select: { amountPence: true, vatAmountPence: true, vatRateBp: true },
  });

  const byRate: Record<number, { totalNetPence: number; totalVatPence: number; count: number }> = {};
  let totalNetPence = 0;
  let totalVatPence = 0;

  // Process supplier bills (positive amounts)
  for (const bill of bills) {
    for (const li of bill.lineItems) {
      const net = Number(li.totalPence ?? 0);
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      totalNetPence += net;
      totalVatPence += vat;

      if (!byRate[li.vatRateBp]) {
        byRate[li.vatRateBp] = { totalNetPence: 0, totalVatPence: 0, count: 0 };
      }
      byRate[li.vatRateBp].totalNetPence += net;
      byRate[li.vatRateBp].totalVatPence += vat;
      byRate[li.vatRateBp].count += 1;
    }
  }

  // Process credit notes (negative amounts)
  for (const inv of creditNotes) {
    for (const li of inv.lineItems) {
      const net = Math.abs(Number(li.subtotalPence ?? 0));
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      totalNetPence -= net;
      totalVatPence -= vat;

      if (!byRate[li.vatRateBp]) {
        byRate[li.vatRateBp] = { totalNetPence: 0, totalVatPence: 0, count: 0 };
      }
      byRate[li.vatRateBp].totalNetPence -= net;
      byRate[li.vatRateBp].totalVatPence -= vat;
      byRate[li.vatRateBp].count += 1;
    }
  }

  // Process reclaimable expense input VAT (positive amounts). amountPence
  // on an expense is the gross cash paid; the stored VAT is the source of
  // truth (derived from the rate at capture time).
  for (const exp of expenses) {
    const vat = Number(exp.vatAmountPence ?? 0);
    if (vat <= 0) continue;
    const net = Math.max(Number(exp.amountPence) - vat, 0);
    const rate = exp.vatRateBp ?? 0;
    totalNetPence += net;
    totalVatPence += vat;

    if (!byRate[rate]) {
      byRate[rate] = { totalNetPence: 0, totalVatPence: 0, count: 0 };
    }
    byRate[rate].totalNetPence += net;
    byRate[rate].totalVatPence += vat;
    byRate[rate].count += 1;
  }

  const breakdown: VatRateBreakdown[] = Object.entries(byRate)
    .map(([rate, data]) => ({
      vatRateBp: Number(rate),
      totalNetPence: data.totalNetPence,
      totalVatPence: data.totalVatPence,
      transactionCount: data.count,
    }))
    .sort((a, b) => a.vatRateBp - b.vatRateBp);

  return { breakdown, totalNetPence, totalVatPence };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Compute VAT for a given period. Aggregates sales (invoices) and purchases
 * (supplier bills + credit notes) by VAT rate, then stores the result as a
 * VatComputation record with associated VatTransaction rows.
 */
export async function computeVat(
  ownerId: string,
  businessId: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<VatComputationDto> {

  if (periodStart >= periodEnd) {
    throw new ApiError("Period start must be before period end", 400);
  }

  // Aggregate sales and purchases by VAT rate
  const sales = await aggregateSalesByVatRate(businessId, periodStart, periodEnd);
  const purchases = await aggregatePurchasesByVatRate(businessId, periodStart, periodEnd);

  const vatDuePence = sales.totalVatPence;
  const vatReclaimedPence = Math.abs(purchases.totalVatPence);
  const netVatDuePence = vatDuePence - vatReclaimedPence;

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });

  // Create the computation record
  const computation = await db.vatComputation.create({
    data: {
      businessId,
      organizationId: biz?.organizationId ?? "",
      periodStart,
      periodEnd,
      totalSalesPence: BigInt(sales.totalNetPence),
      totalPurchasesPence: BigInt(Math.abs(purchases.totalNetPence)),
      vatDuePence: BigInt(vatDuePence),
      vatReclaimedPence: BigInt(vatReclaimedPence),
      netVatDuePence: BigInt(netVatDuePence),
      salesBreakdownJson: JSON.stringify(sales.breakdown),
      purchasesBreakdownJson: JSON.stringify(purchases.breakdown),
    },
  });

  // Create individual transaction records for audit trail
  const txData: Array<{
    computationId: string;
    invoiceId?: string;
    supplierBillId?: string;
    type: string;
    amountPence: bigint;
    vatAmountPence: bigint;
    vatRateBp: number;
    date: Date;
  }> = [];

  // Sales transactions (invoices)
  const salesInvoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: periodStart, lte: periodEnd },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: { vatRateBp: true, subtotalPence: true },
      },
    },
  });

  for (const inv of salesInvoices) {
    for (const li of inv.lineItems) {
      const net = Number(li.subtotalPence ?? 0);
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      txData.push({
        computationId: computation.id,
        invoiceId: inv.id,
        type: "SALES",
        amountPence: BigInt(net),
        vatAmountPence: BigInt(vat),
        vatRateBp: li.vatRateBp,
        date: inv.issuedAt ?? inv.createdAt,
      });
    }
  }

  // Purchase transactions (supplier bills)
  const purchaseBills = await db.supplierBill.findMany({
    where: {
      businessId,
      status: { in: ["RECEIVED", "VERIFIED", "PAID"] },
      dateIssued: { gte: periodStart, lte: periodEnd },
    },
    include: { lineItems: true },
  });

  for (const bill of purchaseBills) {
    for (const li of bill.lineItems) {
      const net = Number(li.totalPence ?? 0);
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      txData.push({
        computationId: computation.id,
        supplierBillId: bill.id,
        type: "PURCHASES",
        amountPence: BigInt(net),
        vatAmountPence: BigInt(vat),
        vatRateBp: li.vatRateBp,
        date: bill.dateIssued,
      });
    }
  }

  // Reclaimable expense transactions (receipted purchases)
  const purchaseExpenses = await db.businessExpense.findMany({
    where: {
      businessId,
      isVatReclaimable: true,
      vatAmountPence: { not: null },
      date: { gte: periodStart, lte: periodEnd },
    },
    select: { amountPence: true, vatAmountPence: true, vatRateBp: true, date: true },
  });

  for (const exp of purchaseExpenses) {
    const vat = Number(exp.vatAmountPence ?? 0);
    if (vat <= 0) continue;
    const net = Math.max(Number(exp.amountPence) - vat, 0);
    txData.push({
      computationId: computation.id,
      type: "PURCHASES",
      amountPence: BigInt(net),
      vatAmountPence: BigInt(vat),
      vatRateBp: exp.vatRateBp ?? 0,
      date: exp.date,
    });
  }

  // Credit note transactions (negated)
  const purchaseCreditNotes = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: periodStart, lte: periodEnd },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: { vatRateBp: true, subtotalPence: true },
      },
    },
  });

  for (const inv of purchaseCreditNotes) {
    for (const li of inv.lineItems) {
      const net = Math.abs(Number(li.subtotalPence ?? 0));
      const vat = Math.round((net * li.vatRateBp) / 10_000);
      txData.push({
        computationId: computation.id,
        invoiceId: inv.id,
        type: "PURCHASES",
        amountPence: BigInt(net),
        vatAmountPence: BigInt(vat),
        vatRateBp: li.vatRateBp,
        date: inv.issuedAt ?? inv.createdAt,
      });
    }
  }

  if (txData.length > 0) {
    await db.vatTransaction.createMany({ data: txData });
  }

  return serializeVatComputation(computation);
}

export interface NetVatPosition {
  outputVatPence: number;
  inputVatPence: number;
  /** Positive = owed to HMRC, negative = repayable (same sign as VatComputationDto.netVatDuePence). */
  netVatDuePence: number;
}

/**
 * Net VAT position with HMRC for a date range (tax-point / issue-date
 * basis), using the same aggregation as computeVat so Self Assessment
 * box 30/16 and the VAT page always agree.
 *
 * Output = sales VAT; input = supplier-bill VAT + reclaimable expense VAT
 * (with credit notes netted on the purchase side, matching computeVat).
 */
export async function getNetVatPosition(
  businessId: string,
  startDate: Date,
  endDate: Date,
): Promise<NetVatPosition> {
  const sales = await aggregateSalesByVatRate(businessId, startDate, endDate);
  const purchases = await aggregatePurchasesByVatRate(businessId, startDate, endDate);

  const outputVatPence = sales.totalVatPence;
  const inputVatPence = Math.abs(purchases.totalVatPence);
  return {
    outputVatPence,
    inputVatPence,
    netVatDuePence: outputVatPence - inputVatPence,
  };
}

/**
 * Get a VAT computation by ID (tenant-scoped).
 */
export async function getVatComputation(
  ownerId: string,
  businessId: string,
  computationId: string,
): Promise<VatComputationDto> {

  const row = await db.vatComputation.findFirst({
    where: { id: computationId, businessId },
  });
  if (!row) throw new ApiError("VAT computation not found", 404);

  return serializeVatComputation(row);
}

/**
 * List past VAT computations for a business.
 */
export async function getVatHistory(
  ownerId: string,
  businessId: string,
): Promise<VatComputationDto[]> {

  const rows = await db.vatComputation.findMany({
    where: { businessId },
    orderBy: { periodStart: "desc" },
  });

  return rows.map(serializeVatComputation);
}

/**
 * Export VAT transactions as CSV for the accountant.
 * Includes both sales and purchases for the given period.
 */
export async function exportVatCsv(
  ownerId: string,
  businessId: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<string> {

  // Find all transactions from computations that overlap this period
  const computations = await db.vatComputation.findMany({
    where: {
      businessId,
      periodStart: { lte: periodEnd },
      periodEnd: { gte: periodStart },
    },
    select: { id: true },
  });

  const compIds = computations.map((c) => c.id);

  if (compIds.length === 0) {
    return "Date,Type,Reference,Net (£),VAT (£),VAT Rate (%)\n";
  }

  const transactions = await db.vatTransaction.findMany({
    where: { computationId: { in: compIds } },
    include: {
      invoice: { select: { invoiceNumber: true } },
      supplierBill: { select: { billNumber: true } },
    },
    orderBy: { date: "asc" },
  });

  const header = "Date,Type,Reference,Net (£),VAT (£),VAT Rate (%)";
  const lines = transactions.map((tx) => {
    const netGBP = (Number(tx.amountPence) / 100).toFixed(2);
    const vatGBP = (Number(tx.vatAmountPence) / 100).toFixed(2);
    const ratePercent = (tx.vatRateBp / 100).toFixed(1);
    const reference = tx.invoice?.invoiceNumber ?? tx.supplierBill?.billNumber ?? "";
    return [
      tx.date.toISOString().split("T")[0],
      tx.type,
      reference,
      netGBP,
      vatGBP,
      ratePercent,
    ].map(csvEscape).join(",");
  });

  return [header, ...lines].join("\n");
}
