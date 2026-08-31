import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";

// ---------------------------------------------------------------------------
// VAT Computation
//
// This module aggregates sales (invoices issued) and purchases (invoices
// received) by VAT rate across a date range, computes VAT due and reclaimable,
// and stores the result as a VatComputation record. The accountant can then
// use these computations when preparing the VAT return.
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
  invoiceId: string;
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
// Helpers
// ---------------------------------------------------------------------------

/**
 * Group confirmed invoice line items by VAT rate and compute net + VAT per rate.
 * Only invoices with status SENT, PARTIAL, PAID, OVERDUE, or ISSUED count.
 */
async function aggregateByVatRate(
  businessId: string,
  startDate: Date,
  endDate: Date,
  type: "SALES" | "PURCHASES",
): Promise<{ breakdown: VatRateBreakdown[]; totalNetPence: number; totalVatPence: number }> {
  // For SALES: invoices issued by this business (type=INVOICE)
  // For PURCHASES: credit notes (type=CREDIT_NOTE) reduce the total
  const invoiceType = type === "SALES" ? "INVOICE" : "CREDIT_NOTE";

  const invoices = await db.invoice.findMany({
    where: {
      businessId,
      type: invoiceType,
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: startDate, lte: endDate },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: {
          vatRateBp: true,
          subtotalPence: true,
        },
      },
    },
  });

  const byRate: Record<number, { totalNetPence: number; totalVatPence: number; count: number }> = {};
  let totalNetPence = 0;
  let totalVatPence = 0;

  for (const inv of invoices) {
    for (const li of inv.lineItems) {
      const net = Number(li.subtotalPence ?? 0);
      const vatRate = li.vatRateBp;
      // VAT is computed as net * rate / 10000
      const vat = Math.round((net * vatRate) / 10_000);

      // For credit notes, negate amounts
      const multiplier = type === "PURCHASES" ? -1 : 1;
      const adjNet = net * multiplier;
      const adjVat = vat * multiplier;

      totalNetPence += adjNet;
      totalVatPence += adjVat;

      if (!byRate[vatRate]) {
        byRate[vatRate] = { totalNetPence: 0, totalVatPence: 0, count: 0 };
      }
      byRate[vatRate].totalNetPence += adjNet;
      byRate[vatRate].totalVatPence += adjVat;
      byRate[vatRate].count += 1;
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

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Compute VAT for a given period. Aggregates sales (invoices) and purchases
 * (credit notes) by VAT rate, then stores the result as a VatComputation
 * record with associated VatTransaction rows.
 */
export async function computeVat(
  ownerId: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<VatComputationDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  if (periodStart >= periodEnd) {
    throw new ApiError("Period start must be before period end", 400);
  }

  // Aggregate sales and purchases by VAT rate
  const sales = await aggregateByVatRate(businessId, periodStart, periodEnd, "SALES");
  const purchases = await aggregateByVatRate(businessId, periodStart, periodEnd, "PURCHASES");

  const vatDuePence = sales.totalVatPence;
  const vatReclaimedPence = Math.abs(purchases.totalVatPence);
  const netVatDuePence = vatDuePence - vatReclaimedPence;

  // Create the computation record with transactions in a single write
  const computation = await db.vatComputation.create({
    data: {
      businessId,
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
  // Sales transactions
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
        select: {
          vatRateBp: true,
          subtotalPence: true,
        },
      },
    },
  });

  const txData: Array<{
    computationId: string;
    invoiceId: string;
    type: string;
    amountPence: bigint;
    vatAmountPence: bigint;
    vatRateBp: number;
    date: Date;
  }> = [];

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

  // Purchase transactions (credit notes)
  const purchaseInvoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "CREDIT_NOTE",
      status: { in: ["SENT", "PARTIAL", "PAID", "OVERDUE", "ISSUED"] },
      issuedAt: { gte: periodStart, lte: periodEnd },
    },
    include: {
      lineItems: {
        where: { isConfirmed: true },
        select: {
          vatRateBp: true,
          subtotalPence: true,
        },
      },
    },
  });

  for (const inv of purchaseInvoices) {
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

/**
 * Get a VAT computation by ID (tenant-scoped).
 */
export async function getVatComputation(
  ownerId: string,
  computationId: string,
): Promise<VatComputationDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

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
): Promise<VatComputationDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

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
  periodStart: Date,
  periodEnd: Date,
): Promise<string> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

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
    return "Date,Type,Invoice Number,Net (£),VAT (£),VAT Rate (%)\n";
  }

  const transactions = await db.vatTransaction.findMany({
    where: { computationId: { in: compIds } },
    include: {
      invoice: {
        select: { invoiceNumber: true },
      },
    },
    orderBy: { date: "asc" },
  });

  const header = "Date,Type,Invoice Number,Net (£),VAT (£),VAT Rate (%)";
  const lines = transactions.map((tx) => {
    const netGBP = (Number(tx.amountPence) / 100).toFixed(2);
    const vatGBP = (Number(tx.vatAmountPence) / 100).toFixed(2);
    const ratePercent = (tx.vatRateBp / 100).toFixed(1);
    return [
      tx.date.toISOString().split("T")[0],
      tx.type,
      tx.invoice.invoiceNumber,
      netGBP,
      vatGBP,
      ratePercent,
    ].join(",");
  });

  return [header, ...lines].join("\n");
}
