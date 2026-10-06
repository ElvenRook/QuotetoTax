import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { computePaymentStatus } from "@/server/invoices";
import { parseBankCsv } from "@/lib/csv-bank";
import { log } from "@/lib/log";
import { writeAudit } from "@/server/audit";
import {
  isGreen,
  normaliseForMatch,
  scoreTransaction,
  WRITE_OFF_TOLERANCE_PENCE,
  type ExpenseCandidate,
  type InvoiceCandidate,
  type MatchConfidence,
  type MatchReason,
} from "@/lib/bank-match-score";

// ---------------------------------------------------------------------------
// Bank Import & Reconciliation
//
// Import CSV bank statements, list transactions, and match them to invoices
// or expenses. Matching a bank transaction to an invoice auto-creates an
// InvoicePayment and marks the invoice as paid (core reconciliation loop).
// Money convention: all amounts in integer pence.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BankImportDto {
  id: string;
  businessId: string;
  originalFilename: string;
  transactionCount: number;
  matchedCount: number;
  createdAt: string;
  /** Rows skipped because they were already imported (response-only, not stored). */
  duplicateCount?: number;
}

export interface BankTransactionDto {
  id: string;
  bankImportId: string;
  date: string;
  description: string;
  amountPence: number;
  reference: string | null;
  status: string;
  matchedExpenseId: string | null;
  matchedInvoiceId: string | null;
  matchedAt: string | null;
  /** How the match was made: null (unmatched/legacy) | MANUAL | GREEN_BATCH | AUTO_REF. */
  matchedVia: string | null;
  createdAt: string;
  balanceAfterPence?: number | null;
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeImport(row: {
  id: string;
  businessId: string;
  originalFilename: string;
  transactionCount: number;
  matchedCount: number;
  createdAt: Date;
}): BankImportDto {
  return {
    id: row.id,
    businessId: row.businessId,
    originalFilename: row.originalFilename,
    transactionCount: row.transactionCount,
    matchedCount: row.matchedCount,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeTransaction(row: {
  id: string;
  bankImportId: string;
  date: Date;
  description: string;
  amountPence: bigint;
  reference: string | null;
  status: string;
  matchedExpenseId: string | null;
  matchedInvoiceId: string | null;
  matchedAt: Date | null;
  createdAt: Date;
  balanceAfterPence?: bigint | null;
  matchedVia?: string | null;
}): BankTransactionDto {
  return {
    id: row.id,
    bankImportId: row.bankImportId,
    date: row.date.toISOString(),
    description: row.description,
    amountPence: Number(row.amountPence),
    reference: row.reference,
    status: row.status,
    matchedExpenseId: row.matchedExpenseId,
    matchedInvoiceId: row.matchedInvoiceId,
    matchedAt: row.matchedAt?.toISOString() ?? null,
    matchedVia: row.matchedVia ?? null,
    createdAt: row.createdAt.toISOString(),
    balanceAfterPence: row.balanceAfterPence != null ? Number(row.balanceAfterPence) : null,
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

/**
 * Import a CSV bank statement. Parses the CSV and creates BankImport +
 * BankTransaction records in a single transaction. Rows already imported for
 * this business (same day + amount + normalised description/reference) are
 * skipped so a re-uploaded statement can never double-count a payment.
 */
export async function importCsv(
  ownerId: string,
  businessId: string,
  filename: string,
  csvText: string,
): Promise<BankImportDto & { duplicateCount: number }> {

  const parsed = parseBankCsv(csvText);

  if (parsed.errors.length > 0 && parsed.rows.length === 0) {
    throw new ApiError(`CSV parsing failed: ${parsed.errors[0].message}`, 400);
  }

  const MAX_BANK_CSV_ROWS = 10_000;
  if (parsed.rows.length > MAX_BANK_CSV_ROWS) {
    throw new ApiError(`CSV too large: ${parsed.rows.length} rows (max ${MAX_BANK_CSV_ROWS})`, 400);
  }

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
  const organizationId = biz?.organizationId ?? "";

  // --- Duplicate detection -------------------------------------------------
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  let duplicateCount = 0;
  let newRows = parsed.rows;

  if (parsed.rows.length > 0) {
    const times = parsed.rows.map((r) => new Date(`${r.date}T00:00:00`).getTime());
    const existing = await db.bankTransaction.findMany({
      where: {
        businessId,
        date: {
          gte: new Date(Math.min(...times) - 86_400_000),
          lte: new Date(Math.max(...times) + 86_400_000),
        },
      },
      select: { date: true, amountPence: true, description: true, reference: true },
    });

    const seen = new Set<string>();
    for (const e of existing) {
      const k = `${dayKey(e.date)}|${Number(e.amountPence)}`;
      seen.add(`${k}|D|${normaliseForMatch(e.description)}`);
      if (e.reference) seen.add(`${k}|R|${normaliseForMatch(e.reference)}`);
    }

    newRows = [];
    for (const row of parsed.rows) {
      const rowDate = new Date(`${row.date}T00:00:00`);
      const k = `${dayKey(rowDate)}|${row.amountPence}`;
      const descKey = `${k}|D|${normaliseForMatch(row.description)}`;
      const refKey = row.reference ? `${k}|R|${normaliseForMatch(row.reference)}` : null;

      if (seen.has(descKey) || (refKey !== null && seen.has(refKey))) {
        duplicateCount++;
        continue;
      }
      seen.add(descKey);
      if (refKey) seen.add(refKey);
      newRows.push(row);
    }

    if (newRows.length === 0) {
      throw new ApiError(
        `Duplicate statement: all ${duplicateCount} transactions already imported`,
        409,
      );
    }
  }

  const import_ = await db.$transaction(async (tx) => {
    const bankImport = await tx.bankImport.create({
      data: {
        businessId,
        organizationId,
        filename: `${Date.now()}-${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
        originalFilename: filename,
        transactionCount: newRows.length,
        matchedCount: 0,
      },
    });

    if (newRows.length > 0) {
      await tx.bankTransaction.createMany({
        data: newRows.map((row) => ({
          bankImportId: bankImport.id,
          businessId,
          organizationId,
          date: new Date(`${row.date}T00:00:00`),
          description: row.description,
          amountPence: BigInt(row.amountPence),
          reference: row.reference || null,
          balanceAfterPence: row.balancePence != null ? BigInt(row.balancePence) : null,
          status: "UNMATCHED" as const,
        })),
      });
    }

    return bankImport;
  });

  log("info", "bank_import.created", {
    businessId,
    importId: import_.id,
    filename,
    transactionCount: newRows.length,
    duplicateCount,
    parseErrors: parsed.errors.length,
  });

  await writeAudit({
    action: "bank_import.create",
    businessId,
    userId: ownerId,
    metadata: {
      importId: import_.id,
      filename,
      transactionCount: newRows.length,
      duplicateCount,
    },
  });

  return { ...serializeImport(import_), duplicateCount };
}

/**
 * List past imports for a business.
 */
export async function listImports(ownerId: string, businessId: string): Promise<BankImportDto[]> {

  const rows = await db.bankImport.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeImport);
}

// ---------------------------------------------------------------------------
// Import summary — tie-out + reconciliation aging (A7)
// ---------------------------------------------------------------------------

export interface ImportSummary {
  totalInPence: number;
  totalOutPence: number;
  netPence: number;
  unmatchedCount: number;
  /** Unmatched transactions bucketed by age (days since statement date). */
  aging: { d0_7: number; d8_30: number; d31_60: number; d60_plus: number };
  /**
   * Statement balance tie-out: opening (first balance − first amount) plus
   * every recorded movement versus the last recorded balance. delta 0 = the
   * imported rows account for the statement's own running balance; a gap
   * usually means missing rows or an out-of-sequence upload.
   */
  tieOut: {
    hasBalances: boolean;
    openingBalancePence: number | null;
    closingBalancePence: number | null;
    deltaPence: number | null;
  };
}

function buildImportSummary(
  txs: Array<{
    amountPence: bigint;
    status: string;
    date: Date;
    balanceAfterPence?: bigint | null;
  }>,
): ImportSummary {
  let totalInPence = 0;
  let totalOutPence = 0;
  let unmatchedCount = 0;
  const aging = { d0_7: 0, d8_30: 0, d31_60: 0, d60_plus: 0 };
  const now = Date.now();

  for (const t of txs) {
    const a = Number(t.amountPence);
    if (a > 0) totalInPence += a;
    else totalOutPence += -a;

    if (t.status === "UNMATCHED") {
      unmatchedCount++;
      const days = Math.floor((now - t.date.getTime()) / 86_400_000);
      if (days <= 7) aging.d0_7++;
      else if (days <= 30) aging.d8_30++;
      else if (days <= 60) aging.d31_60++;
      else aging.d60_plus++;
    }
  }

  const first = txs[0];
  const last = txs[txs.length - 1];
  const hasBalances =
    txs.length > 0 && first.balanceAfterPence != null && last.balanceAfterPence != null;

  if (hasBalances) {
    const openingBalancePence = Number(first.balanceAfterPence) - Number(first.amountPence);
    const closingBalancePence = Number(last.balanceAfterPence);
    const netPence = totalInPence - totalOutPence;
    return {
      totalInPence,
      totalOutPence,
      netPence,
      unmatchedCount,
      aging,
      tieOut: {
        hasBalances: true,
        openingBalancePence,
        closingBalancePence,
        deltaPence: closingBalancePence - (openingBalancePence + netPence),
      },
    };
  }

  return {
    totalInPence,
    totalOutPence,
    netPence: totalInPence - totalOutPence,
    unmatchedCount,
    aging,
    tieOut: { hasBalances: false, openingBalancePence: null, closingBalancePence: null, deltaPence: null },
  };
}

/**
 * Get a single import by ID (tenant-scoped).
 */
export async function getImport(
  ownerId: string,
  businessId: string,
  importId: string,
): Promise<BankImportDto & { transactions: BankTransactionDto[]; summary: ImportSummary }> {

  const import_ = await db.bankImport.findFirst({
    where: { id: importId, businessId },
    include: {
      transactions: { orderBy: { date: "asc" } },
    },
  });
  if (!import_) throw new ApiError("Bank import not found", 404);

  return {
    ...serializeImport(import_),
    transactions: import_.transactions.map(serializeTransaction),
    summary: buildImportSummary(import_.transactions),
  };
}

/**
 * List transactions for a business, optionally filtered by status.
 */
export async function listTransactions(
  ownerId: string,
  businessId: string,
  opts?: { status?: string; importId?: string },
): Promise<BankTransactionDto[]> {

  const where: Record<string, unknown> = { businessId };
  if (opts?.status) where.status = opts.status;
  if (opts?.importId) where.bankImportId = opts.importId;

  const rows = await db.bankTransaction.findMany({
    where,
    orderBy: { date: "desc" },
  });

  return rows.map(serializeTransaction);
}

/**
 * Match a bank transaction to an expense.
 */
export async function matchTransactionToExpense(
  ownerId: string,
  businessId: string,
  transactionId: string,
  expenseId: string,
  opts?: { matchedVia?: string },
): Promise<BankTransactionDto> {

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  const matchedVia = opts?.matchedVia ?? "MANUAL";
  const updated = await db.bankTransaction.update({
    where: { id: transactionId },
    data: {
      status: "MATCHED",
      matchedExpenseId: expenseId,
      matchedAt: new Date(),
      matchedVia,
    },
  });

  // Update the import's matched count
  await db.bankImport.update({
    where: { id: tx.bankImportId },
    data: { matchedCount: { increment: 1 } },
  });

  await writeAudit({
    action: "bank_transaction.match_expense",
    businessId,
    userId: ownerId,
    metadata: { transactionId, expenseId, matchedVia },
  });

  return serializeTransaction(updated);
}

/**
 * Match a bank transaction to an invoice. Auto-creates an InvoicePayment
 * and updates the invoice status (core reconciliation loop).
 */
export async function matchTransactionToInvoice(
  ownerId: string,
  businessId: string,
  transactionId: string,
  invoiceId: string,
  opts?: { writeOffRemainder?: boolean; matchedVia?: string },
): Promise<BankTransactionDto> {

  const bankTx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!bankTx) throw new ApiError("Bank transaction not found", 404);
  if (bankTx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

  const amountPence = Number(bankTx.amountPence);
  if (amountPence <= 0) {
    throw new ApiError("Only incoming payments (credits) can be matched to invoices", 400);
  }

  let writeOffPence = 0;
  const matchedVia = opts?.matchedVia ?? "MANUAL";

  // Create the InvoicePayment and update invoice status in a transaction
  await db.$transaction(async (tx) => {
    // Re-read bank tx inside transaction to guard against concurrent matching
    const freshBankTx = await tx.bankTransaction.findFirst({ where: { id: transactionId } });
    if (!freshBankTx) throw new ApiError("Bank transaction not found", 404);
    if (freshBankTx.status === "MATCHED") throw new ApiError("Transaction is already matched", 409);

    // Re-read invoice inside transaction to guard against concurrent payments
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, businessId },
    });
    if (!invoice) throw new ApiError("Invoice not found", 404);
    if (invoice.type === "CREDIT_NOTE") throw new ApiError("Cannot match to a credit note", 409);
    if (invoice.status === "VOID" || invoice.status === "DRAFT") {
      throw new ApiError("Cannot match to a void or draft invoice", 409);
    }
    if (invoice.status === "PAID") throw new ApiError("Invoice is already fully paid", 409);

    // Overpayment guard: a bank line may never credit more than what is still
    // owed (audit PAY-02 — silent over-credit is invisible to reconciliation).
    // Skipped when the invoice carries no computed grand total.
    const grandBefore = Number(invoice.grandTotalPence ?? 0);
    let paidBefore = 0;
    if (grandBefore > 0) {
      const existingPayments = await tx.invoicePayment.findMany({ where: { invoiceId } });
      paidBefore = existingPayments
        .filter((p) => p.status !== "BOUNCED")
        .reduce((acc, p) => acc + Number(p.amountPence), 0);
      if (amountPence > grandBefore - paidBefore) {
        throw new ApiError(
          `Payment exceeds the outstanding balance (£${((grandBefore - paidBefore) / 100).toFixed(2)})`,
          400,
        );
      }
    }

    // Generate payment reference
    const business = await tx.business.findFirst({ where: { id: businessId }, select: { paymentSeq: true } });
    if (!business) throw new ApiError("Business not found", 404);
    const nextSeq = business.paymentSeq + 1;
    const paymentRef = `PAY-${String(nextSeq).padStart(5, "0")}-${bankTx.date.getFullYear()}`;
    await tx.business.update({ where: { id: businessId }, data: { paymentSeq: nextSeq } });

    await tx.invoicePayment.create({
      data: {
        invoiceId,
        businessId,
        amountPence: BigInt(amountPence),
        paymentRef,
        method: "BACS",
        reference: bankTx.reference ?? `Bank import ${bankTx.description}`.substring(0, 120),
        notes: `Matched from bank transaction on ${bankTx.date.toISOString().split("T")[0]}`,
        receivedAt: bankTx.date,
        recordedById: ownerId,
        bankTransactionId: transactionId,
      },
    });

    // Optional rounding write-off: clear a ≤£1 residual so a penny-short
    // payment lands the invoice on PAID instead of leaving dust open.
    // Never applies to background auto-match (AUTO_REF posts exact amounts only).
    if (opts?.writeOffRemainder && matchedVia !== "AUTO_REF" && grandBefore > 0) {
      const residual = grandBefore - (paidBefore + amountPence);
      if (residual > WRITE_OFF_TOLERANCE_PENCE) {
        throw new ApiError(
          `Remainder (£${(residual / 100).toFixed(2)}) exceeds the £1.00 write-off tolerance`,
          400,
        );
      }
      if (residual > 0) {
        writeOffPence = residual;
        const writeOffSeq = nextSeq + 1;
        await tx.business.update({ where: { id: businessId }, data: { paymentSeq: writeOffSeq } });
        await tx.invoicePayment.create({
          data: {
            invoiceId,
            businessId,
            amountPence: BigInt(residual),
            paymentRef: `PAY-${String(writeOffSeq).padStart(5, "0")}-${bankTx.date.getFullYear()}`,
            method: "WRITE_OFF",
            reference: "Rounding write-off",
            notes: `Rounding remainder written off at bank match ${transactionId}`,
            receivedAt: bankTx.date,
            recordedById: ownerId,
            // No bankTransactionId: the bank row links to the real payment only.
          },
        });
      }
    }

    // Recalculate invoice status
    const grand = Number(invoice.grandTotalPence ?? 0);
    const allPayments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = allPayments.filter((p) => p.status !== "BOUNCED").reduce((acc, p) => acc + Number(p.amountPence), 0);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, bankTx.date, invoice.dueAt);

    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status,
        paidAt,
        updatedByUser: { connect: { id: ownerId } },
      },
    });

    // Mark the bank transaction as matched
    await tx.bankTransaction.update({
      where: { id: transactionId },
      data: {
        status: "MATCHED",
        matchedInvoiceId: invoiceId,
        matchedAt: new Date(),
        matchedVia,
      },
    });

    // Update import matched count
    await tx.bankImport.update({
      where: { id: bankTx.bankImportId },
      data: { matchedCount: { increment: 1 } },
    });
  });

  await writeAudit({
    action: "bank_transaction.match_invoice",
    businessId,
    userId: ownerId,
    metadata: { transactionId, invoiceId, amountPence, writeOffPence, matchedVia },
  });

  // Re-fetch the updated transaction
  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Unmatch a bank transaction. If it was matched to an invoice, deletes the
 * associated InvoicePayment and recalculates invoice status.
 */
export async function unmatchTransaction(
  ownerId: string,
  businessId: string,
  transactionId: string,
): Promise<BankTransactionDto> {

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "UNMATCHED") throw new ApiError("Transaction is not matched", 409);

  await db.$transaction(async (prismaTx) => {
    // If matched to an invoice, delete the associated payment and recalculate status
    if (tx.matchedInvoiceId) {
      // Primary: direct link recorded at match time (all matches since the
      // bank-reconciliation migration). Unambiguous by construction.
      const linked = await prismaTx.invoicePayment.findFirst({
        where: { bankTransactionId: tx.id },
      });

      // Legacy fallback for payments created before the link column existed:
      // same invoice + amount + received date + the bank-match notes marker.
      // Much tighter than a bare amount+date lookup, which could delete an
      // unrelated payment sharing both.
      let paymentToDelete = linked;
      if (!paymentToDelete) {
        const legacyCandidates = await prismaTx.invoicePayment.findMany({
          where: {
            invoiceId: tx.matchedInvoiceId,
            businessId,
            amountPence: tx.amountPence,
            receivedAt: tx.date,
            notes: { contains: "Matched from bank transaction" },
          },
          orderBy: { createdAt: "desc" },
        });
        if (legacyCandidates.length > 1) {
          log("warn", "bank.unmatch_ambiguous_legacy", {
            businessId,
            transactionId: tx.id,
            candidates: legacyCandidates.length,
          });
        }
        paymentToDelete = legacyCandidates[0] ?? null;
      }

      if (paymentToDelete) {
        await prismaTx.invoicePayment.delete({ where: { id: paymentToDelete.id } });

        // Recalculate invoice status
        const inv = await prismaTx.invoice.findFirst({ where: { id: tx.matchedInvoiceId, businessId } });
        if (inv) {
          const grand = Number(inv.grandTotalPence ?? 0);
          const payments = await prismaTx.invoicePayment.findMany({ where: { invoiceId: tx.matchedInvoiceId } });
          const totalPaid = payments.filter((p) => p.status !== "BOUNCED").reduce((acc, p) => acc + Number(p.amountPence), 0);
          const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

          await prismaTx.invoice.update({
            where: { id: tx.matchedInvoiceId },
            data: {
              status,
              paidAt,
              updatedByUser: { connect: { id: ownerId } },
            },
          });
        }
      }
    }

    // Unmatch the transaction
    await prismaTx.bankTransaction.update({
      where: { id: transactionId },
      data: {
        status: "UNMATCHED",
        matchedExpenseId: null,
        matchedInvoiceId: null,
        matchedAt: null,
        matchedVia: null,
      },
    });

    // Decrement the import's matched count
    await prismaTx.bankImport.update({
      where: { id: tx.bankImportId },
      data: { matchedCount: { decrement: 1 } },
    });
  });

  await writeAudit({
    action: "bank_transaction.unmatch",
    businessId,
    userId: ownerId,
    metadata: { transactionId, previousMatchedVia: tx.matchedVia },
  });

  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Ignore an unmatched transaction — noise such as bank fees, internal
 * transfers or a line the bookkeeper has ruled out. Ignored rows leave the
 * working queue but stay visible under the Ignored filter; restore returns
 * them to UNMATCHED. Only unmatched rows can be ignored (match/unmatch first).
 */
export async function ignoreTransaction(
  ownerId: string,
  businessId: string,
  transactionId: string,
): Promise<BankTransactionDto> {

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "IGNORED") throw new ApiError("Transaction is already ignored", 409);
  if (tx.status !== "UNMATCHED") throw new ApiError("Only unmatched transactions can be ignored", 409);

  await db.bankTransaction.update({
    where: { id: transactionId },
    data: { status: "IGNORED" },
  });

  await writeAudit({
    action: "bank_transaction.ignore",
    businessId,
    userId: ownerId,
    metadata: { transactionId },
  });

  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/** Put an ignored or on-account transaction back into the unmatched queue. */
export async function restoreTransaction(
  ownerId: string,
  businessId: string,
  transactionId: string,
): Promise<BankTransactionDto> {

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status !== "IGNORED" && tx.status !== "ON_ACCOUNT") {
    throw new ApiError("Only ignored or on-account transactions can be restored", 409);
  }

  if (tx.status === "ON_ACCOUNT") {
    // Release the parked credit (only when nothing has been applied yet).
    await db.$transaction(async (t) => {
      const credit = await t.accountCredit.findFirst({ where: { bankTransactionId: tx.id } });
      if (credit && credit.appliedPence > 0n) {
        throw new ApiError("Credit has already been applied to invoices and cannot be released", 409);
      }
      if (credit) await t.accountCredit.delete({ where: { id: credit.id } });
      await t.bankTransaction.update({
        where: { id: transactionId },
        data: { status: "UNMATCHED" },
      });
    });
  } else {
    await db.bankTransaction.update({
      where: { id: transactionId },
      data: { status: "UNMATCHED" },
    });
  }

  await writeAudit({
    action: "bank_transaction.restore",
    businessId,
    userId: ownerId,
    metadata: { transactionId, from: tx.status },
  });

  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Park an unmatched incoming credit "on account" — money received that does
 * not belong to any invoice yet (deposit, part-payment ahead of work, or a
 * customer with no open invoice). Creates an OPEN AccountCredit so the
 * receipt stays visible as money held, and the bank row leaves the queue.
 */
export async function parkOnAccount(
  ownerId: string,
  businessId: string,
  transactionId: string,
): Promise<BankTransactionDto> {

  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);
  if (tx.status === "ON_ACCOUNT") throw new ApiError("Transaction is already on account", 409);
  if (tx.status !== "UNMATCHED") throw new ApiError("Only unmatched transactions can be put on account", 409);
  if (Number(tx.amountPence) <= 0) {
    throw new ApiError("Only incoming credits can be put on account", 400);
  }

  const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
  const organizationId = biz?.organizationId ?? null;

  await db.$transaction(async (t) => {
    await t.accountCredit.create({
      data: {
        businessId,
        organizationId,
        amountPence: tx.amountPence,
        bankTransactionId: tx.id,
        status: "OPEN",
        notes: `Parked from bank transaction ${tx.id}`,
      },
    });
    await t.bankTransaction.update({
      where: { id: transactionId },
      data: { status: "ON_ACCOUNT" },
    });
  });

  await writeAudit({
    action: "bank_transaction.on_account",
    businessId,
    userId: ownerId,
    metadata: { transactionId, amountPence: Number(tx.amountPence) },
  });

  const updated = await db.bankTransaction.findFirst({ where: { id: transactionId, businessId } });
  if (!updated) throw new ApiError("Bank transaction not found", 404);
  return serializeTransaction(updated);
}

/**
 * Get the count of unmatched transactions for the dashboard card.
 */
export async function getUnmatchedCount(ownerId: string, businessId: string): Promise<number> {

  return db.bankTransaction.count({
    where: { businessId, status: "UNMATCHED" },
  });
}

/**
 * Suggest matches for a bank transaction — ranked, explainable candidates
 * from the pure matching engine (credits → invoices, debits → expenses).
 * Never mutates: system proposes, person decides.
 */
export interface SuggestResult {
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    title: string;
    grandTotalPence: number;
    clientName: string | null;
    outstandingPence: number;
    confidence: MatchConfidence | null;
    score: number;
    reasons: MatchReason[];
  }>;
  expenses: Array<{
    id: string;
    description: string;
    amountPence: number;
    date: string;
    confidence: MatchConfidence | null;
    score: number;
    reasons: MatchReason[];
  }>;
}

const OPEN_INVOICE_STATUSES = ["SENT", "PARTIAL", "OVERDUE"] as const;
const MAX_CANDIDATE_INVOICES = 500;
const MAX_CANDIDATE_EXPENSES = 100;

/**
 * Bulk-load open invoices with their outstanding balance (grand total minus
 * non-bounced payments) — one query per run, scored in memory.
 * Exported for the background auto-match sweep (bank-auto-match.ts).
 */
export async function loadInvoiceCandidates(businessId: string): Promise<InvoiceCandidate[]> {
  const rows = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: [...OPEN_INVOICE_STATUSES] },
    },
    include: {
      client: { select: { name: true } },
      payments: {
        where: { OR: [{ status: null }, { status: { not: "BOUNCED" } }] },
        select: { amountPence: true },
      },
    },
    orderBy: { issuedAt: "desc" },
    take: MAX_CANDIDATE_INVOICES,
  });

  return rows.flatMap((inv) => {
    const grand = Number(inv.grandTotalPence ?? 0);
    const paid = inv.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
    const outstanding = grand - paid;
    if (outstanding <= 0) return [];
    return [{
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      title: inv.title,
      grandTotalPence: grand,
      outstandingPence: outstanding,
      issuedAt: inv.issuedAt,
      dueAt: inv.dueAt,
      clientName: inv.billToName ?? inv.client?.name ?? null,
    }];
  });
}

/** Expenses within a ±5%/£1 amount window of a debit's magnitude. */
async function loadExpenseCandidates(
  businessId: string,
  absAmountPence: number,
): Promise<ExpenseCandidate[]> {
  const tolerance = Math.max(Math.round(absAmountPence * 0.05), 100);
  const rows = await db.businessExpense.findMany({
    where: {
      businessId,
      amountPence: {
        gte: BigInt(Math.max(absAmountPence - tolerance, 0)),
        lte: BigInt(absAmountPence + tolerance),
      },
    },
    orderBy: { date: "desc" },
    take: MAX_CANDIDATE_EXPENSES,
  });

  return rows.map((exp) => ({
    id: exp.id,
    description: exp.description,
    amountPence: Number(exp.amountPence),
    date: exp.date,
  }));
}

export async function suggestMatches(
  ownerId: string,
  businessId: string,
  transactionId: string,
): Promise<SuggestResult> {
  const tx = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
  });
  if (!tx) throw new ApiError("Bank transaction not found", 404);

  const amountPence = Number(tx.amountPence);
  if (amountPence === 0) return { invoices: [], expenses: [] };

  const signal = {
    amountPence,
    date: tx.date,
    reference: tx.reference,
    description: tx.description,
  };

  if (amountPence > 0) {
    const candidates = await loadInvoiceCandidates(businessId);
    const scored = scoreTransaction(signal, candidates, []);
    return {
      invoices: scored.invoices.map((s) => ({
        id: s.candidate.id,
        invoiceNumber: s.candidate.invoiceNumber,
        title: s.candidate.title,
        grandTotalPence: s.candidate.grandTotalPence,
        clientName: s.candidate.clientName,
        outstandingPence: s.candidate.outstandingPence,
        confidence: s.confidence,
        score: s.score,
        reasons: s.reasons,
      })),
      expenses: [],
    };
  }

  const candidates = await loadExpenseCandidates(businessId, Math.abs(amountPence));
  const scored = scoreTransaction(signal, [], candidates);
  return {
    invoices: [],
    expenses: scored.expenses.map((s) => ({
      id: s.candidate.id,
      description: s.candidate.description,
      amountPence: s.candidate.amountPence,
      date: s.candidate.date.toISOString().split("T")[0],
      confidence: s.confidence,
      score: s.score,
      reasons: s.reasons,
    })),
  };
}

/**
 * Bulk-accept GREEN-tier matches across all unmatched transactions.
 *
 * GREEN = reference uniquely identifies one open invoice (amount not over
 * balance), or exactly one invoice carries the exact outstanding amount
 * inside the date window — the human clicked "Auto-match"; per-row BLUE
 * candidates are counted but left for review, never posted.
 */
export async function bulkAcceptGreen(
  ownerId: string,
  businessId: string,
): Promise<{ matched: number; suggested: number; skipped: number }> {
  const unmatched = await db.bankTransaction.findMany({
    where: { businessId, status: "UNMATCHED" },
    orderBy: { date: "asc" },
  });
  if (unmatched.length === 0) return { matched: 0, suggested: 0, skipped: 0 };

  const invoiceCandidates = await loadInvoiceCandidates(businessId);

  let matched = 0;
  let suggested = 0;
  let skipped = 0;

  for (const tx of unmatched) {
    const amountPence = Number(tx.amountPence);
    if (amountPence === 0) {
      skipped++;
      continue;
    }
    const signal = {
      amountPence,
      date: tx.date,
      reference: tx.reference,
      description: tx.description,
    };

    try {
      if (amountPence > 0) {
        const scored = scoreTransaction(signal, invoiceCandidates, []);
        const green = scored.invoices.find(isGreen);
        if (green) {
          await matchTransactionToInvoice(ownerId, businessId, tx.id, green.candidate.id, {
            matchedVia: "GREEN_BATCH",
          });
          matched++;
        } else if (scored.invoices.length > 0) {
          suggested++;
        } else {
          skipped++;
        }
      } else {
        const expenseCandidates = await loadExpenseCandidates(businessId, Math.abs(amountPence));
        const scored = scoreTransaction(signal, [], expenseCandidates);
        const green = scored.expenses.find(isGreen);
        if (green) {
          await matchTransactionToExpense(ownerId, businessId, tx.id, green.candidate.id, {
            matchedVia: "GREEN_BATCH",
          });
          matched++;
        } else if (scored.expenses.length > 0) {
          suggested++;
        } else {
          skipped++;
        }
      }
    } catch {
      // Race: matched elsewhere between read and write — count as skipped.
      skipped++;
    }
  }

  return { matched, suggested, skipped };
}
