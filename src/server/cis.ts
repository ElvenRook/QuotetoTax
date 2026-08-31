import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";

// ---------------------------------------------------------------------------
// CIS Deduction Tracking (simplified — subcontractor-side)
//
// In the UK Construction Industry Scheme (CIS), contractors deduct money
// from subcontractor payments and pass it to HMRC. These deductions count
// toward the subcontractor's tax bill (self-assessment). This module tracks
// those deductions so the user can see the total for their tax return.
//
// Money convention: all amounts in integer pence. Rates in basis points.
// ---------------------------------------------------------------------------

const CIS_DEFAULT_RATE_BP = 2000; // 20%

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CisDeductionDto {
  id: string;
  invoiceId: string;
  businessId: string;
  amountPence: number;
  rate: number;
  deductionDate: string;
  notes: string | null;
  recordedAt: string;
}

export interface CisSummary {
  year: number;
  totalDeductionsPence: number;
  totalDeductionsCount: number;
  byRate: Record<number, { amountPence: number; count: number }>;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeCisDeduction(row: {
  id: string;
  invoiceId: string;
  businessId: string;
  amountPence: bigint;
  rate: number;
  deductionDate: Date;
  notes: string | null;
  recordedAt: Date;
}): CisDeductionDto {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    businessId: row.businessId,
    amountPence: Number(row.amountPence),
    rate: row.rate,
    deductionDate: row.deductionDate.toISOString(),
    notes: row.notes,
    recordedAt: row.recordedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getTaxYearForDate(date: Date): number {
  const month = date.getMonth();
  const day = date.getDate();
  const year = date.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

function getTaxYearRange(taxYear: number): { start: Date; end: Date } {
  return {
    start: new Date(taxYear - 1, 3, 6),
    end: new Date(taxYear, 3, 5),
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Record a CIS deduction against an invoice. The deduction represents money
 * the contractor has withheld from payment and passed to HMRC on the
 * subcontractor's behalf.
 *
 * @param ownerId - The business owner's user ID
 * @param invoiceId - The invoice this deduction relates to
 * @param amountPence - The deduction amount in pence
 * @param rateBp - The CIS deduction rate in basis points (default 2000 = 20%)
 * @param deductionDate - When the deduction was made
 * @param notes - Optional notes about the deduction
 */
export async function recordCisDeduction(
  ownerId: string,
  invoiceId: string,
  amountPence: number,
  rateBp: number = CIS_DEFAULT_RATE_BP,
  deductionDate: Date = new Date(),
  notes?: string,
): Promise<CisDeductionDto> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  if (amountPence <= 0) {
    throw new ApiError("CIS deduction amount must be greater than zero", 400);
  }
  if (rateBp < 0 || rateBp > 10000) {
    throw new ApiError("CIS deduction rate must be between 0 and 10000 basis points", 400);
  }

  // Verify the invoice belongs to this business
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { id: true, type: true, status: true },
  });
  if (!invoice) throw new ApiError("Invoice not found", 404);
  if (invoice.type === "CREDIT_NOTE") {
    throw new ApiError("CIS deductions cannot be recorded against credit notes", 409);
  }

  const created = await db.cisDeduction.create({
    data: {
      invoiceId,
      businessId,
      amountPence: BigInt(amountPence),
      rate: rateBp,
      deductionDate,
      notes: notes?.trim() ?? null,
    },
  });

  return serializeCisDeduction(created);
}

/**
 * List CIS deductions for a business in a given tax year.
 */
export async function getCisDeductions(
  ownerId: string,
  year?: number,
): Promise<CisDeductionDto[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const taxYear = year ?? getTaxYearForDate(new Date());
  const { start, end } = getTaxYearRange(taxYear);

  const rows = await db.cisDeduction.findMany({
    where: {
      businessId,
      deductionDate: { gte: start, lte: end },
    },
    orderBy: { deductionDate: "desc" },
  });

  return rows.map(serializeCisDeduction);
}

/**
 * Get a summary of CIS deductions for a tax year — total deductions and
 * breakdown by rate. This is what feeds into self-assessment.
 */
export async function getCisSummary(
  ownerId: string,
  year?: number,
): Promise<CisSummary> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const taxYear = year ?? getTaxYearForDate(new Date());
  const { start, end } = getTaxYearRange(taxYear);

  const rows = await db.cisDeduction.findMany({
    where: {
      businessId,
      deductionDate: { gte: start, lte: end },
    },
    select: {
      amountPence: true,
      rate: true,
    },
  });

  let totalDeductionsPence = 0;
  let totalDeductionsCount = 0;
  const byRate: Record<number, { amountPence: number; count: number }> = {};

  for (const row of rows) {
    const amount = Number(row.amountPence);
    totalDeductionsPence += amount;
    totalDeductionsCount += 1;

    if (!byRate[row.rate]) {
      byRate[row.rate] = { amountPence: 0, count: 0 };
    }
    byRate[row.rate].amountPence += amount;
    byRate[row.rate].count += 1;
  }

  return {
    year: taxYear,
    totalDeductionsPence,
    totalDeductionsCount,
    byRate,
  };
}

/**
 * Export CIS deductions as CSV for the accountant.
 * Format: Date,Invoice Number,Client,Amount (£),Rate (%),Notes
 */
export async function exportCisCsv(
  ownerId: string,
  year?: number,
): Promise<string> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("Business not found", 404);

  const taxYear = year ?? getTaxYearForDate(new Date());
  const { start, end } = getTaxYearRange(taxYear);

  const rows = await db.cisDeduction.findMany({
    where: {
      businessId,
      deductionDate: { gte: start, lte: end },
    },
    include: {
      invoice: {
        select: {
          invoiceNumber: true,
          client: { select: { name: true } },
        },
      },
    },
    orderBy: { deductionDate: "desc" },
  });

  const header = "Date,Invoice Number,Client,Amount (£),Rate (%),Notes";
  const lines = rows.map((row) => {
    const amountGBP = (Number(row.amountPence) / 100).toFixed(2);
    const ratePercent = (row.rate / 100).toFixed(1);
    const clientName = row.invoice.client?.name ?? "";
    const notes = row.notes ? `"${row.notes.replace(/"/g, '""')}"` : "";
    return [
      row.deductionDate.toISOString().split("T")[0],
      row.invoice.invoiceNumber,
      `"${clientName.replace(/"/g, '""')}"`,
      amountGBP,
      ratePercent,
      notes,
    ].join(",");
  });

  return [header, ...lines].join("\n");
}
