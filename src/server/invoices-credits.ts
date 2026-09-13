/**
 * Credit-note lifecycle: create, issue, void, allocate, and unallocate.
 *
 * Depends on `invoices-helpers` for pure types/serializers and on the main
 * app DB/auth layer for transactions.  The main `invoices.ts` re-exports
 * everything from here so existing consumers don't need to change imports.
 */

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { renderPaymentRef } from "@/lib/calc/numbering";
import { lineSubtotalPence } from "@/server/invoices-helpers";
import { resolveBusiness } from "@/server/businesses";
import { retainUntilFor as retentionDate } from "@/lib/retention";
import {
  computePaymentStatus,
  sumPayments,
  INVOICE_INCLUDE,
  serializeInvoice,
} from "@/server/invoices-helpers";
import type { InvoiceLineItemInput } from "@/server/invoices-helpers";
import type { Prisma } from "@prisma/client";

// Helper to persist line items + recompute totals (same as in invoices.ts)
async function persistInvoice(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  lineItems: InvoiceLineItemInput[],
  vatRateBp: number,
  isCisReverseCharge: boolean,
) {
  const { computeInvoiceTotals } = await import("@/lib/calc/invoice");
  const data = lineItems.map((li, i) => {
    const subtotal = lineSubtotalPence(li);
    return {
      invoiceId,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence !== null && li.unitCostPence !== undefined ? BigInt(li.unitCostPence) : null,
      labourHours: li.labourHours,
      labourRatePencePerHour: li.labourRatePencePerHour !== null && li.labourRatePencePerHour !== undefined ? BigInt(li.labourRatePencePerHour) : null,
      vatRateBp: li.vatRateBp,
      sortOrder: i,
      isManual: li.isManual ?? true,
      isAiSuggested: li.isAiSuggested ?? false,
      isConfirmed: li.isConfirmed ?? true,
      subtotalPence: BigInt(subtotal),
      totalPence: BigInt(subtotal),
    };
  });
  if (data.length > 0) {
    await tx.invoiceLineItem.createMany({ data });
  }
  const totals = computeInvoiceTotals(lineItems, { vatRateBp, isCisReverseCharge });
  await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      netSubtotalPence: BigInt(totals.netSubtotalPence),
      vatAmountPence: BigInt(totals.vatAmountPence),
      grandTotalPence: BigInt(totals.grandTotalPence),
      cisVatWouldHaveBeenPence: totals.cisVatWouldHaveBeenPence === null ? null : BigInt(totals.cisVatWouldHaveBeenPence),
      isComputed: true,
    },
  });
  const row = await tx.invoice.findFirst({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
  if (!row) throw new ApiError("Invoice not found", 404);
  return row;
}

async function nextCreditNoteNumber(tx: Prisma.TransactionClient, businessId: string, format: string, now: Date) {
  const { renderQuoteNumber } = await import("@/lib/calc/numbering");
  const business = await tx.business.findUnique({ where: { id: businessId } });
  if (!business) throw new ApiError("No business profile found", 404);
  const seq = business.creditNoteSeq + 1;
  const creditNoteNumber = renderQuoteNumber(format, seq, now);
  await tx.business.update({ where: { id: businessId }, data: { creditNoteSeq: seq } });
  return creditNoteNumber;
}

// ----------------------------------------------------------------------------
// Credit notes
// ----------------------------------------------------------------------------

export interface CreditNoteInput {
  originalInvoiceId: string;
  reason?: string;
  lineItems?: InvoiceLineItemInput[];
  title?: string;
}

/**
 * Create a credit note against a PAID invoice. Copies bill-to snapshot,
 * VAT settings, and CIS flag from the original. Line items are negated.
 * Starts as DRAFT — call issueCreditNote() to issue.
 */
export async function createCreditNote(ownerId: string, input: CreditNoteInput) {
  const { businessId, organizationId, settings } = await resolveBusiness(ownerId);
  return db.$transaction(async (tx) => {
    const original = await tx.invoice.findFirst({
      where: { id: input.originalInvoiceId, businessId },
      include: { lineItems: { orderBy: { sortOrder: "asc" } } },
    });
    if (!original) throw new ApiError("Invoice not found", 404);
    if (original.type !== "INVOICE") throw new ApiError("Credit notes can only be created against invoices.", 409);
    if (original.status !== "PAID") throw new ApiError("Credit notes can only be created against paid invoices.", 409);

    // Build credit note line items — negate all amounts from the original
    const lineItems: InvoiceLineItemInput[] = (input.lineItems && input.lineItems.length > 0
      ? input.lineItems
      : original.lineItems.map((li) => ({
          description: li.description,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: li.unitCostPence !== null ? -Math.abs(Number(li.unitCostPence)) : null,
          labourHours: li.labourHours,
          labourRatePencePerHour: li.labourRatePencePerHour !== null ? -Math.abs(Number(li.labourRatePencePerHour)) : null,
          vatRateBp: li.vatRateBp,
          isManual: true,
          isAiSuggested: false,
          isConfirmed: true,
        }))
    );

    const now = new Date();
    const creditNoteNumber = await nextCreditNoteNumber(tx, businessId, settings.creditNoteNumberFormat, now);

    const creditNote = await tx.invoice.create({
      data: {
        businessId,
        organizationId,
        clientId: original.clientId,
        type: "CREDIT_NOTE",
        creditNoteOfId: original.id,
        creditNoteReason: input.reason?.trim() || null,
        invoiceNumber: creditNoteNumber,
        title: input.title?.trim() || `Credit note for ${original.invoiceNumber}`,
        description: original.description ?? "",
        currency: original.currency,
        clientIsBusiness: original.clientIsBusiness,
        isVatRegistered: original.isVatRegistered,
        vatNumber: original.vatNumber,
        billToName: original.billToName,
        billToCompanyName: original.billToCompanyName,
        billToAddressLine1: original.billToAddressLine1,
        billToAddressLine2: original.billToAddressLine2,
        billToCity: original.billToCity,
        billToCounty: original.billToCounty,
        billToPostcode: original.billToPostcode,
        billToPhone: original.billToPhone,
        billToEmail: original.billToEmail,
        vatRateBp: original.vatRateBp,
        isCisReverseCharge: original.isCisReverseCharge,
        cisDeductionRate: original.cisDeductionRate,
        cisVatWouldHaveBeenPence: original.cisVatWouldHaveBeenPence,
        statutoryInterestBaseRateBp: original.statutoryInterestBaseRateBp,
        paymentTerms: "",
        paymentDueDays: 0,
        revision: 1,
        createdById: ownerId,
        retainedUntil: retentionDate(now, 6),
      },
    });

    const row = await persistInvoice(tx, creditNote.id, lineItems, original.vatRateBp, original.isCisReverseCharge);
    return serializeInvoice(row);
  });
}

/**
 * Issue a draft credit note — transitions DRAFT → ISSUED, stamps the tax point.
 */
export async function issueCreditNote(businessId: string, creditNoteId: string, ownerId: string) {
  return db.$transaction(async (tx) => {
    const cn = await tx.invoice.findFirst({ where: { id: creditNoteId, businessId }, include: { lineItems: true } });
    if (!cn) throw new ApiError("Credit note not found", 404);
    if (cn.type !== "CREDIT_NOTE") throw new ApiError("This is not a credit note.", 409);
    if (cn.status !== "DRAFT") throw new ApiError("Only draft credit notes can be issued.", 409);

    const pending = await tx.invoiceLineItem.count({ where: { invoiceId: creditNoteId, isAiSuggested: true, isConfirmed: false } });
    if (pending > 0) {
      throw new ApiError(
        `This credit note has ${pending} AI-suggested line item${pending === 1 ? "" : "s"} that ${pending === 1 ? "has" : "have"} not been reviewed. Confirm or remove them before issuing.`,
        409,
      );
    }

    const now = new Date();
    const updated = await tx.invoice.update({
      where: { id: creditNoteId },
      data: {
        status: "ISSUED",
        issuedAt: now,
        sentAt: now,
        updatedByUser: { connect: { id: ownerId } },
        retainedUntil: retentionDate(cn.createdAt, 6),
      },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}

/**
 * Void an issued credit note.
 */
export async function voidCreditNote(businessId: string, creditNoteId: string, ownerId: string, voidReason?: string) {
  return db.$transaction(async (tx) => {
    const cn = await tx.invoice.findFirst({ where: { id: creditNoteId, businessId } });
    if (!cn) throw new ApiError("Credit note not found", 404);
    if (cn.type !== "CREDIT_NOTE") throw new ApiError("This is not a credit note.", 409);
    if (cn.status === "VOID") throw new ApiError("Credit note is already void.", 409);
    if (cn.status === "DRAFT") throw new ApiError("Draft credit notes cannot be voided — delete them instead.", 409);

    const updated = await tx.invoice.update({
      where: { id: creditNoteId },
      data: { status: "VOID", voidedAt: new Date(), voidReason: voidReason?.trim() || null, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}

// ----------------------------------------------------------------------------
// Allocate a credit note against an invoice
// ----------------------------------------------------------------------------

export async function allocateCreditNote(
  businessId: string,
  creditNoteId: string,
  targetInvoiceId: string,
  ownerId: string,
) {
  return db.$transaction(async (tx) => {
    // Validate the credit note
    const cn = await tx.invoice.findFirst({
      where: { id: creditNoteId, businessId },
      include: { payments: true },
    });
    if (!cn) throw new ApiError("Credit note not found", 404);
    if (cn.type !== "CREDIT_NOTE") throw new ApiError("This is not a credit note.", 409);
    if (cn.status !== "ISSUED") throw new ApiError("Only issued credit notes can be allocated.", 409);

    // Validate the target invoice
    const target = await tx.invoice.findFirst({
      where: { id: targetInvoiceId, businessId },
      include: { payments: true },
    });
    if (!target) throw new ApiError("Target invoice not found", 404);
    if (target.type !== "INVOICE") throw new ApiError("Target must be an invoice, not a credit note.", 409);
    if (target.status === "VOID" || target.status === "DRAFT") {
      throw new ApiError("Cannot allocate against a draft or void invoice.", 409);
    }

    // Compute credit note outstanding: grand total (negative) minus any existing
    // allocations.  Allocations are recorded as negative payments on TARGET
    // invoices with `reference` = credit-note number and `method` = "credit-note".
    const cnGrand = Number(cn.grandTotalPence ?? 0);
    const existingAllocations = await tx.invoicePayment.findMany({
      where: {
        method: "credit-note",
        reference: cn.invoiceNumber,
        invoice: { businessId, type: "INVOICE" },
      },
      select: { amountPence: true },
    });
    const totalAllocated = existingAllocations.reduce(
      (acc, p) => acc + Math.abs(Number(p.amountPence)),
      0,
    );
    const cnOutstanding = cnGrand + totalAllocated; // cnGrand is negative; +totalAllocated moves toward 0
    if (cnOutstanding >= 0) throw new ApiError("This credit note has no remaining credit to allocate.", 409);

    // Compute target invoice outstanding
    const targetGrand = Number(target.grandTotalPence ?? 0);
    const targetPaid = sumPayments(target.payments);
    const targetOutstanding = targetGrand - targetPaid;
    if (targetOutstanding <= 0) throw new ApiError("This invoice has no outstanding balance.", 409);

    // Allocate the lesser of credit remaining and invoice outstanding
    const allocateAmount = Math.min(Math.abs(cnOutstanding), targetOutstanding);

    // Generate payment reference
    const business = await tx.business.findFirst({ where: { id: businessId }, select: { paymentSeq: true } });
    if (!business) throw new ApiError("Business not found", 404);
    const nextSeq = business.paymentSeq + 1;
    const paymentRef = renderPaymentRef(nextSeq, new Date());
    await tx.business.update({ where: { id: businessId }, data: { paymentSeq: nextSeq } });

    // Create a negative payment on the target invoice (credit offset)
    await tx.invoicePayment.create({
      data: {
        invoiceId: targetInvoiceId,
        businessId,
        amountPence: BigInt(-allocateAmount),
        paymentRef,
        method: "credit-note",
        reference: cn.invoiceNumber,
        notes: `Credit note allocation: ${cn.invoiceNumber}`,
        receivedAt: new Date(),
        recordedById: ownerId,
      },
    });

    // Recompute target invoice status
    const updatedPayments = await tx.invoicePayment.findMany({ where: { invoiceId: targetInvoiceId } });
    const totalPaid = sumPayments(updatedPayments);
    const { status, paidAt } = computePaymentStatus(targetGrand, totalPaid, null, target.dueAt);

    const updatedTarget = await tx.invoice.update({
      where: { id: targetInvoiceId },
      data: {
        status,
        paidAt,
        updatedByUser: { connect: { id: ownerId } },
      },
      include: INVOICE_INCLUDE,
    });

    return serializeInvoice(updatedTarget);
  });
}

// ----------------------------------------------------------------------------
// Unallocate a credit note payment (reverse allocation)
// ----------------------------------------------------------------------------

export async function unallocatePayment(
  businessId: string,
  invoiceId: string,
  paymentId: string,
  ownerId: string,
) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId } });
    if (!inv) throw new ApiError("Invoice not found", 404);
    if (inv.status === "VOID") throw new ApiError("Payments cannot be removed from a voided invoice.", 409);

    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoiceId } });
    if (!payment) throw new ApiError("Payment not found", 404);
    if (payment.method !== "credit-note") {
      throw new ApiError("This payment is not a credit note allocation.", 409);
    }

    await tx.invoicePayment.delete({ where: { id: paymentId } });

    const grand = Number(inv.grandTotalPence ?? 0);
    const payments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = sumPayments(payments);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { status, paidAt, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}
