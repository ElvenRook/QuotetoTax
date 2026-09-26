import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { renderQuoteNumber } from "@/lib/calc/numbering";
import { sum } from "@/lib/money";
import { lineSubtotalPence, computeInvoiceTotals } from "@/lib/calc/invoice";
export { lineSubtotalPence, computeInvoiceTotals };
import { toNum, addDays } from "@/lib/utils";
import { invoiceTeamWhere } from "@/lib/team-scope";
import { NOTIFICATION_TYPES, notifyAssignedUser } from "@/server/notifications";
import { log } from "@/lib/log";
import { resolveBusiness } from "@/server/businesses";
import { scheduleRemindersForInvoice, schedulePreDueReminder } from "@/server/reminders";
import type { Prisma, InvoiceStatus } from "@prisma/client";
import { dispatchWebhookEvent } from "@/server/webhooks";

// Re-export pure helpers (types, serialization, bill-to, interest, etc.)
export {
  computePaymentStatus,
  sumPayments as _sumPayments,
  retainUntilFor,
  billToSnapshot,
  clearBillToSnapshot,
  calculateStatutoryInterest,
  INVOICE_INCLUDE,
  serializeInvoice,
  type InvoiceLineItemInput,
  type InvoiceLineItemDto,
  type InvoicePaymentDto,
  type InvoiceDto,
  type BillToClientSource,
  type BillToSiteSource,
  type BillToSnapshot,
  type StatutoryInterestResult,
  type InvoiceRow,
} from "@/server/invoices-helpers";

import {
  sumPayments,
  retainUntilFor,
  billToSnapshot,
  clearBillToSnapshot,
  calculateStatutoryInterest,
  INVOICE_INCLUDE,
  serializeInvoice,
  persistInvoice,
  assertInvoiceAiReviewed,
  type InvoiceLineItemInput,
} from "@/server/invoices-helpers";

// Re-export credit-note operations
export {
  createCreditNote,
  issueCreditNote,
  voidCreditNote,
  allocateCreditNote,
  unallocatePayment,
  type CreditNoteInput,
} from "@/server/invoices-credits";

// Re-export payment operations
export {
  recordInvoicePayment,
  deleteInvoicePayment,
  bouncePayment,
  clearPayment,
} from "@/server/invoices-payments";

/**
 * Invoicing service.
 *
 * Rules enforced here (never anywhere else):
 *  - every query is tenant-scoped to the owner's business
 *  - invoice numbers are assigned inside a transaction (sequential, no gaps,
 *    unique per business — HMRC requirement)
 *  - all totals are computed deterministically in integer pence, never by clients
 *  - invoices snapshot VAT/CIS/payment terms at issue time; sent invoices can
 *    only be changed via an explicit revision that snapshots the previous
 *    amount and bumps the revision counter (credit notes handle PAID cases)
 *  - statutory interest & compensation follow the Late Payment of Commercial
 *    Debts (Interest) Act 1998 (B2B only)
 */

// resolveBusiness — imported from @/server/businesses

// toNum, addDays — imported from @/lib/utils

// ----------------------------------------------------------------------------
// Statutory interest (Late Payment of Commercial Debts (Interest) Act 1998)
// ----------------------------------------------------------------------------

/** Load an overdue B2B invoice and compute its statutory interest as of now. */
export async function computeInvoiceInterest(businessId: string, invoiceId: string) {
  await sweepOverdue(businessId);
  const inv = await db.invoice.findFirst({ where: { id: invoiceId, businessId } });
  if (!inv) throw new ApiError("Invoice not found", 404);
  if (!inv.clientIsBusiness) throw new ApiError("Statutory interest applies to B2B invoices only.", 409);
  if (inv.status !== "OVERDUE") throw new ApiError("Statutory interest accrues on overdue invoices only.", 409);
  if (!inv.dueAt) throw new ApiError("This invoice has no due date.", 409);

  const payments = await db.invoicePayment.findMany({ where: { invoiceId }, orderBy: { receivedAt: "asc" } });
  const outstanding = Math.max(0, Number(inv.grandTotalPence ?? 0) - sumPayments(payments));

  return {
    ...calculateStatutoryInterest({
      dueAt: inv.dueAt,
      outstandingPence: outstanding,
      debtValuePence: Number(inv.grandTotalPence ?? 0),
      baseRateBp: inv.statutoryInterestBaseRateBp,
      asOf: new Date(),
    }),
    outstandingPence: outstanding,
    baseRateBp: inv.statutoryInterestBaseRateBp,
  };
}

// ----------------------------------------------------------------------------
// Creation
// ----------------------------------------------------------------------------

export async function nextInvoiceNumber(tx: Prisma.TransactionClient, businessId: string, format: string, now: Date) {
  // Atomic increment — Postgres row lock serialises concurrent creators.
  const { invoiceSeq } = await tx.business
    .update({
      where: { id: businessId },
      data: { invoiceSeq: { increment: 1 } },
      select: { invoiceSeq: true },
    })
    .catch((e: unknown) => {
      if (e && typeof e === "object" && "code" in e && e.code === "P2025") {
        throw new ApiError("No business profile found", 404);
      }
      throw e;
    });
  return renderQuoteNumber(format, invoiceSeq, now);
}

/** Create an invoice from an ACCEPTED quotation. */
export async function createInvoiceFromQuotation(
  ownerId: string,
  quotationId: string,
  opts: { isCisReverseCharge?: boolean; cisDeductionRate?: number; clientIsBusiness?: boolean; paymentDueDays?: number; title?: string } = {},
) {
  const { businessId, organizationId, vatNumber, settings } = await resolveBusiness(ownerId);
  const result = await db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({
      where: { id: quotationId, businessId },
      include: { lineItems: { orderBy: { sortOrder: "asc" } }, client: true },
    });
    if (!quote) throw new ApiError("Quotation not found", 404);
    if (quote.status !== "ACCEPTED") {
      throw new ApiError("Only accepted quotations can be invoiced.", 409);
    }

    // Block if a job already exists for this quotation — costs must be invoiced from the job
    const existingJob = await tx.jobCosting.findFirst({
      where: { quotationId: quote.id },
      select: { id: true },
    });
    if (existingJob) {
      throw new ApiError("This quotation already has a job. Please invoice from the job to include all costs.", 409);
    }

    const confirmed = quote.lineItems.filter((li) => li.isConfirmed);
    const lineItems: InvoiceLineItemInput[] = confirmed.map((li) => {
      const net = Number(li.totalPence ?? 0);
      const qty = li.quantity > 0 ? li.quantity : 1;
      return {
        description: li.description,
        quantity: qty,
        unit: li.unit,
        // Display-only unit price; the copied line value drives the subtotal so
        // per-line amounts match what the client accepted.
        unitCostPence: Math.round(net / qty),
        // NOTE: labourHours/labourRate are intentionally nulled here — the
        // accepted figure is a lump-sum total from the quote, not a hours×rate
        // breakdown. The balance line absorbs any rounding from Math.round(net/qty).
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: quote.vatRateBp,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
      };
    });

    // The accepted figure is the quotation's grand total. Its net (excl. VAT)
    // includes quote-level overhead, contingency, discount and profit that a
    // simple line-value copy would drop. Add a balance line so the invoice
    // reproduces the accepted amount exactly.
    const acceptedNet = Math.max(Number(quote.grandTotalPence ?? 0) - Number(quote.vatAmountPence ?? 0), 0);
    const copiedNet = sum(lineItems.map((li) => lineSubtotalPence(li)));
    const balancePence = Math.max(acceptedNet - copiedNet, 0);
    if (balancePence !== 0) {
      lineItems.push({
        description: "Balance of accepted quotation (overheads, contingency, discount, profit)",
        quantity: 1,
        unit: "",
        unitCostPence: balancePence,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: quote.vatRateBp,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
      });
    }

    const now = new Date();
    const invoiceNumber = await nextInvoiceNumber(tx, businessId, settings.invoiceNumberFormat, now);
    const paymentDueDays = Math.max(opts.paymentDueDays ?? settings.defaultInvoicePaymentDays, 1);
    const billTo = quote.client ? billToSnapshot(quote.client, quote) : null;

    const invoice = await tx.invoice.create({
      data: {
        businessId,
        organizationId,
        clientId: quote.clientId,
        sourceQuotationId: quote.id,
        invoiceNumber,
        title: opts.title?.trim() || `${quote.title} — invoice`,
        description: quote.description ?? "",
        currency: quote.currency || "GBP",
        clientIsBusiness: opts.clientIsBusiness ?? Boolean(quote.client?.companyName),
        isVatRegistered: settings.isVatRegistered,
        vatNumber: settings.isVatRegistered ? vatNumber : null,
        ...(billTo ?? {}),
        vatRateBp: quote.vatRateBp,
        isCisReverseCharge: opts.isCisReverseCharge ?? false,
        cisDeductionRate: opts.cisDeductionRate ?? settings.vatRateBp,
        statutoryInterestBaseRateBp: settings.statutoryInterestBaseRateBp,
        paymentTerms: settings.defaultInvoicePaymentTerms,
        paymentDueDays,
        revision: 1,
        createdById: ownerId,
        retainedUntil: retainUntilFor(now, null),
      },
    });

    const row = await persistInvoice(tx, invoice.id, lineItems, quote.vatRateBp, opts.isCisReverseCharge ?? false);
    return serializeInvoice(row);
  });

  dispatchWebhookEvent(businessId, "invoice.created", result.id).catch(() => {});
  return result;
}

/** Create a manual invoice from scratch. */
export async function createManualInvoice(
  ownerId: string,
  input: {
    clientId?: string | null;
    title?: string;
    description?: string;
    lineItems?: InvoiceLineItemInput[];
    isCisReverseCharge?: boolean;
    cisDeductionRate?: number;
    clientIsBusiness?: boolean;
    paymentDueDays?: number;
  } = {},
) {
  const { businessId, organizationId, vatNumber, settings } = await resolveBusiness(ownerId);
  const result = await db.$transaction(async (tx) => {
    const clientId: string | null = input.clientId ?? null;
    const client = clientId
      ? await tx.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } })
      : null;
    if (clientId && !client) throw new ApiError("Client not found", 404);
    const billTo = client ? billToSnapshot(client) : null;

    const now = new Date();
    const invoiceNumber = await nextInvoiceNumber(tx, businessId, settings.invoiceNumberFormat, now);
    const paymentDueDays = Math.max(input.paymentDueDays ?? settings.defaultInvoicePaymentDays, 1);
    const vatRateBp = settings.vatRateBp;

    const invoice = await tx.invoice.create({
      data: {
        businessId,
        organizationId,
        clientId,
        invoiceNumber,
        title: input.title?.trim() || "New invoice",
        description: input.description ?? "",
        currency: settings.currency,
        clientIsBusiness: input.clientIsBusiness ?? true,
        isVatRegistered: settings.isVatRegistered,
        vatNumber: settings.isVatRegistered ? vatNumber : null,
        ...(billTo ?? {}),
        vatRateBp,
        isCisReverseCharge: input.isCisReverseCharge ?? false,
        cisDeductionRate: input.cisDeductionRate ?? settings.vatRateBp,
        statutoryInterestBaseRateBp: settings.statutoryInterestBaseRateBp,
        paymentTerms: settings.defaultInvoicePaymentTerms,
        paymentDueDays,
        revision: 1,
        createdById: ownerId,
        retainedUntil: retainUntilFor(now, null),
      },
    });

    const row = await persistInvoice(tx, invoice.id, input.lineItems ?? [], vatRateBp, input.isCisReverseCharge ?? false);
    return serializeInvoice(row);
  });

  dispatchWebhookEvent(businessId, "invoice.created", result.id).catch(() => {});
  return result;
}

// ----------------------------------------------------------------------------
// Retrieval / listing
// ----------------------------------------------------------------------------

const SWEEP_OVERDUE_MIN_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const lastSweepOverdue = new Map<string, number>();

export async function getInvoiceForOwner(ownerId: string, businessId: string, invoiceId: string) {
  await sweepOverdue(businessId);
  const inv = await db.invoice.findFirst({ where: { id: invoiceId, businessId }, include: INVOICE_INCLUDE });
  if (!inv) throw new ApiError("Invoice not found", 404);
  return serializeInvoice(inv);
}

export interface InvoiceListOptions {
  q?: string;
  status?: InvoiceStatus;
  type?: "INVOICE" | "CREDIT_NOTE";
  createdById?: string;
  assignedToId?: string;
  /** Filter by team assignment. null = "All Teams" (no filter). */
  teamId?: string | null;
  page?: number;
  limit?: number;
  sort?: "updated" | "created" | "value";
}

/** Lazily mark overdue — SENT/PARTIAL invoices whose due date has fully passed. */
export async function sweepOverdue(businessId: string): Promise<{ overdueCount: number }> {
  const now = Date.now();
  const last = lastSweepOverdue.get(businessId) ?? 0;
  if (now - last < SWEEP_OVERDUE_MIN_INTERVAL_MS) return { overdueCount: 0 };
  lastSweepOverdue.set(businessId, now);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  // Find invoices that will become overdue so we can notify their assignees
  const newlyOverdueInvoices = await db.invoice.findMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL"] },
      dueAt: { lt: startOfToday },
    },
    select: { id: true, invoiceNumber: true, assignedToId: true, billToName: true, billToCompanyName: true },
  });

  const result = await db.invoice.updateMany({
    where: {
      businessId,
      type: "INVOICE",
      status: { in: ["SENT", "PARTIAL"] },
      dueAt: { lt: startOfToday },
    },
    data: { status: "OVERDUE" },
  });

  // Fire-and-forget: notify assignees of overdue invoices
  if (newlyOverdueInvoices.length > 0) {
    for (const inv of newlyOverdueInvoices) {
      if (inv.assignedToId) {
        notifyAssignedUser({
          businessId,
          userId: inv.assignedToId,
          actorId: null,
          type: NOTIFICATION_TYPES.INVOICE_OVERDUE,
          title: `Invoice ${inv.invoiceNumber} is overdue`,
          body: `Invoice for ${inv.billToCompanyName || inv.billToName || "the client"} has passed its due date.`,
          resourceType: "invoice",
          resourceId: inv.id,
        });
      }
      // Fire-and-forget: dispatch webhook event
      dispatchWebhookEvent(businessId, "invoice.overdue", inv.id).catch(() => {});
    }
  }

  // Auto-schedule reminders for newly overdue invoices
  if (result.count > 0) {
    const overdueInvoices = await db.invoice.findMany({
      where: {
        businessId,
        type: "INVOICE",
        status: "OVERDUE",
        dueAt: { not: null },
      },
      select: { id: true },
    });
    for (const inv of overdueInvoices) {
      await scheduleRemindersForInvoice(businessId, inv.id);
    }
  }

  return { overdueCount: result.count };
}

export async function listInvoices(businessId: string, opts: InvoiceListOptions = {}) {
  await sweepOverdue(businessId);

  const page = Math.max(opts.page ?? 1, 1);
  const limit = Math.min(opts.limit ?? 20, 100);
  const where: Prisma.InvoiceWhereInput = {
    businessId,
    ...(opts.type ? { type: opts.type } : { type: "INVOICE" }),
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.createdById ? { createdById: opts.createdById } : {}),
    ...(opts.assignedToId ? { assignedToId: opts.assignedToId } : {}),
    ...invoiceTeamWhere(opts.teamId),
    ...(opts.q
      ? {
          OR: [
            { invoiceNumber: { contains: opts.q } },
            { title: { contains: opts.q } },
            { client: { is: { name: { contains: opts.q } } } },
            { client: { is: { companyName: { contains: opts.q } } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.InvoiceOrderByWithRelationInput =
    opts.sort === "value"
      ? { grandTotalPence: "desc" }
      : opts.sort === "updated"
        ? { updatedAt: "desc" }
        : { createdAt: "desc" };

  const [items, total] = await Promise.all([
    db.invoice.findMany({ where, orderBy, skip: (page - 1) * limit, take: limit, include: INVOICE_INCLUDE }),
    db.invoice.count({ where }),
  ]);

  return { items: items.map(serializeInvoice), total, page, limit };
}

// ----------------------------------------------------------------------------
// Update — DRAFT is free-form; sent invoices need an explicit revision
// ----------------------------------------------------------------------------

export interface InvoicePatch {
  clientId?: string | null;
  title?: string;
  description?: string;
  creditNoteReason?: string | null;
  isCisReverseCharge?: boolean;
  cisDeductionRate?: number;
  clientIsBusiness?: boolean;
  vatRateBp?: number;
  paymentDueDays?: number;
  paymentTerms?: string;
  // AI flagging — settable to a non-empty JSON string only (never cleared via PATCH).
  aiWarningsJson?: string | null;
  assignedToId?: string | null;
}

/**
 * Revise a sent invoice. Snapshot the current (pre-change) state into
 * InvoiceRevision under the current revision number, then bump the counter so
 * the amended amount is clearly identified as revision N+1.
 */
async function snapshotInvoiceRevision(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  revisionNumber: number,
  dataJson: unknown,
  createdById: string,
) {
  await tx.invoiceRevision.create({
    data: {
      invoiceId,
      revisionNumber,
      dataJson: JSON.stringify(dataJson),
      createdById,
    },
  });
}

export async function listInvoiceRevisions(businessId: string, invoiceId: string) {
  const invoice = await db.invoice.findFirst({ where: { id: invoiceId, businessId }, select: { id: true } });
  if (!invoice) throw new ApiError("Invoice not found", 404);
  return db.invoiceRevision.findMany({
    where: { invoiceId, invoice: { businessId } },
    orderBy: { revisionNumber: "desc" },
    take: 50,
    select: { revisionNumber: true, createdAt: true, createdById: true, dataJson: true },
  });
}

export async function updateInvoice(
  businessId: string,
  invoiceId: string,
  patch: InvoicePatch,
  ownerId: string,
  lineItems?: InvoiceLineItemInput[],
  opts: { revise?: boolean } = {},
) {
  const result = await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId }, include: INVOICE_INCLUDE });
    if (!inv) throw new ApiError("Invoice not found", 404);

    if (inv.status === "VOID") throw new ApiError("A voided invoice cannot be edited.", 409);
    if (inv.status === "PAID") throw new ApiError("A paid invoice cannot be edited — issue a credit note instead.", 409);
    const revising = opts.revise === true && inv.status !== "DRAFT";
    if (!revising && inv.status !== "DRAFT") {
      throw new ApiError("Only draft invoices can be edited. To correct a sent invoice, revise it explicitly.", 409);
    }

    if (revising) {
      // Lock the invoice row and consume the revision counter before writing
      // the snapshot (same race as updateQuote): keying off `inv.revision`
      // from the pre-lock findFirst let a concurrent revise claim the same
      // (invoiceId, revisionNumber) and P2002 the whole transaction.
      const locked = await tx.invoice.update({
        where: { id: invoiceId },
        data: { revision: { increment: 1 }, updatedByUser: { connect: { id: ownerId } } },
        select: { revision: true },
      });
      await snapshotInvoiceRevision(tx, invoiceId, locked.revision - 1, serializeInvoice(inv), ownerId);
    }

    const data: Prisma.InvoiceUpdateInput = {
      updatedByUser: { connect: { id: ownerId } },
    };
    if (patch.clientId !== undefined) {
      if (patch.clientId) {
        const client = await tx.client.findFirst({
          where: { id: patch.clientId, businessId, deletedAt: null },
        });
        if (!client) throw new ApiError("Client not found", 404);
        data.client = { connect: { id: patch.clientId } };
        // Re-attaching must keep the same site-address fallback as creation —
        // otherwise saving a draft created from a quotation drops the site
        // address whenever the client record itself has no address.
        const site = inv.sourceQuotationId
          ? await tx.quotation.findFirst({
              where: { id: inv.sourceQuotationId, businessId },
              select: {
                siteAddressLine1: true,
                siteAddressLine2: true,
                siteCity: true,
                sitePostcode: true,
              },
            })
          : null;
        Object.assign(data, billToSnapshot(client, site));
      } else {
        data.client = { disconnect: true };
        Object.assign(data, clearBillToSnapshot);
      }
    }
    if (patch.title !== undefined) data.title = patch.title;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.creditNoteReason !== undefined) data.creditNoteReason = patch.creditNoteReason;
    if (patch.isCisReverseCharge !== undefined) data.isCisReverseCharge = patch.isCisReverseCharge;
    if (patch.cisDeductionRate !== undefined) data.cisDeductionRate = patch.cisDeductionRate;
    if (patch.clientIsBusiness !== undefined) data.clientIsBusiness = patch.clientIsBusiness;
    if (patch.vatRateBp !== undefined) data.vatRateBp = patch.vatRateBp;
    if (patch.paymentDueDays !== undefined) data.paymentDueDays = Math.max(patch.paymentDueDays, 1);
    if (patch.paymentTerms !== undefined) data.paymentTerms = patch.paymentTerms;
    // New AI-drafted content flags the invoice for review and invalidates any
    // earlier review; clearing is only done by the review-ai endpoint.
    if (patch.aiWarningsJson) {
      data.aiWarningsJson = patch.aiWarningsJson;
      data.aiReviewedAt = null;
      data.aiReviewedBy = null;
    }
    if (patch.assignedToId !== undefined) {
      if (patch.assignedToId) {
        // Dormant-from-HTTP but validated now (M-02): a future schema that
        // exposes assignedToId must not connect a foreign-tenant user.
        const assignBiz = await tx.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
        const assignMember = assignBiz?.organizationId
          ? await tx.member.findFirst({ where: { userId: patch.assignedToId, organizationId: assignBiz.organizationId } })
          : null;
        if (!assignMember) throw new ApiError("Assignee not found", 404);
        data.assignedTo = { connect: { id: patch.assignedToId } };
      } else {
        data.assignedTo = { disconnect: true };
      }
    }

    const updated = await tx.invoice.update({ where: { id: invoiceId }, data });

    let final: Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;
    if (lineItems && lineItems.length >= 0) {
      await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
      final = await persistInvoice(tx, invoiceId, lineItems, updated.vatRateBp, updated.isCisReverseCharge);
    } else {
      // No new line items, but VAT rate / CIS may have changed — recompute totals.
      // Read current rows first (they hold subtotals), then replace them so no
      // stale data or duplicate rows survive a fields-only patch.
      const current = await tx.invoiceLineItem.findMany({ where: { invoiceId }, orderBy: { sortOrder: "asc" } });
      const mapped: InvoiceLineItemInput[] = current.map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unit: li.unit,
        unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
        labourHours: li.labourHours,
        labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
        vatRateBp: li.vatRateBp,
        isManual: li.isManual,
        isAiSuggested: li.isAiSuggested,
        isConfirmed: li.isConfirmed,
        jobCostEntryId: li.jobCostEntryId,
      }));
      await tx.invoiceLineItem.deleteMany({ where: { invoiceId } });
      final = await persistInvoice(tx, invoiceId, mapped, updated.vatRateBp, updated.isCisReverseCharge);
    }

    // A revision that brings a PARTIAL or OVERDUE invoice down to (or below)
    // what has already been paid leaves nothing outstanding — flip it to PAID.
    if (revising && (inv.status === "PARTIAL" || inv.status === "OVERDUE")) {
      const paid = sumPayments(final.payments);
      const grand = toNum(final.grandTotalPence) ?? 0;
      if (grand > 0 && paid >= grand) {
        final = await tx.invoice.update({
          where: { id: invoiceId },
          data: { status: "PAID", paidAt: new Date(), updatedByUser: { connect: { id: ownerId } } },
          include: INVOICE_INCLUDE,
        });
      }
    }
    return serializeInvoice(final);
  });

  // Emit notification for assignment change (best-effort, after transaction commits)
  if (patch.assignedToId !== undefined && patch.assignedToId) {
    notifyAssignedUser({
      businessId,
      userId: patch.assignedToId,
      actorId: ownerId,
      type: NOTIFICATION_TYPES.INVOICE_ASSIGNED,
      title: "Invoice assigned to you",
      body: `You have been assigned to an invoice.`,
      resourceType: "invoice",
      resourceId: invoiceId,
    });
  }

  return result;
}

// ----------------------------------------------------------------------------
// Status transitions
// ----------------------------------------------------------------------------

export async function setInvoiceStatus(businessId: string, invoiceId: string, status: InvoiceStatus, ownerId: string, opts: { issuedAt?: string; voidReason?: string } = {}) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId }, include: { lineItems: true } });
    if (!inv) throw new ApiError("Invoice not found", 404);

    if (status === "SENT") {
      if (inv.status !== "DRAFT") throw new ApiError("Only draft invoices can be sent.", 409);
      await assertInvoiceAiReviewed(tx, invoiceId, "invoice");
      const now = new Date();
      const issued = opts.issuedAt ? new Date(`${opts.issuedAt}T00:00:00`) : now;
      // NOTE: T00:00:00 uses local midnight — correct for single-user local
      // deployments where server tz = user tz. For multi-tenant/server
      // deployments, use T00:00:00.000Z (UTC midnight) instead.
      if (Number.isNaN(issued.getTime())) throw new ApiError("Invalid issue date", 400);
      const dueAt = addDays(issued, inv.paymentDueDays || 30);
      const updated = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: "SENT",
          issuedAt: issued,
          dueAt,
          sentAt: now,
          updatedByUser: { connect: { id: ownerId } },
          // The tax point is now known — retention runs 6 years from it.
          retainedUntil: retainUntilFor(inv.createdAt, issued),
        },
        include: INVOICE_INCLUDE,
      });

      // Schedule pre-due reminder (3 days before dueDate) outside the transaction
      schedulePreDueReminder(businessId, invoiceId, dueAt).catch((e) => log("warn", "fire_and_forget.schedule_reminder_failed", { error: e instanceof Error ? e.message : String(e) }));

      // Fire-and-forget: notify the assigned user that the invoice was sent
      if (inv.assignedToId && inv.assignedToId !== ownerId) {
        notifyAssignedUser({
          businessId,
          userId: inv.assignedToId,
          actorId: ownerId,
          type: NOTIFICATION_TYPES.INVOICE_SENT,
          title: `Invoice ${inv.invoiceNumber} sent`,
          body: `Invoice has been sent to ${inv.billToCompanyName || inv.billToName || "the client"}.`,
          resourceType: "invoice",
          resourceId: invoiceId,
        });
      }

      // Fire-and-forget: dispatch webhook event
      dispatchWebhookEvent(businessId, "invoice.sent", invoiceId).catch(() => {});

      return serializeInvoice(updated);
    }

    if (status === "VOID") {
      if (inv.status === "PAID") throw new ApiError("A paid invoice cannot be voided — issue a credit note instead.", 409);
      if (inv.status === "VOID") throw new ApiError("Invoice is already void.", 409);
      const updated = await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: "VOID", voidedAt: new Date(), voidReason: opts.voidReason?.trim() || null, updatedByUser: { connect: { id: ownerId } } },
        include: INVOICE_INCLUDE,
      });
      return serializeInvoice(updated);
    }

    throw new ApiError("Invoice status is managed by the system (send, record payments, void).", 400);
  });
}

/**
 * Record the owner's review of AI-drafted content: clears the pending flag and
 * stamps the audit trail. Idempotent — a document with no pending warnings is
 * returned unchanged.
 */
export async function markInvoiceAiReviewed(businessId: string, invoiceId: string, ownerId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId } });
    if (!inv) throw new ApiError("Invoice not found", 404);

    if (!inv.aiWarningsJson) {
      const current = await tx.invoice.findFirst({ where: { id: invoiceId }, include: INVOICE_INCLUDE });
      if (!current) throw new ApiError("Invoice not found", 404);
      return serializeInvoice(current);
    }

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { aiWarningsJson: null, aiReviewedAt: new Date(), aiReviewedBy: ownerId, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}

// Re-export GDPR functions from sub-module
export { redactClientData, purgeRetiredInvoiceData, exportClientData } from "@/server/invoices-gdpr";

// Re-export dashboard helpers from sub-module
export type { PaymentsDashboardDto, PaymentAggregate } from "@/server/invoices-dashboard";
export {
  quarterOf,
  quarterLabel,
  methodLabel,
  bucketPaymentsByQuarter,
  topPayersFor,
  methodSplitFor,
} from "@/server/invoices-dashboard";
import { bucketPaymentsByQuarter, topPayersFor, methodSplitFor, type PaymentAggregate, type PaymentsDashboardDto } from "@/server/invoices-dashboard";

export async function getInvoiceDashboardStats(ownerId: string, businessId: string) {
  await sweepOverdue(businessId);

  const [unpaidRows, overdueRows, recent, payments] = await Promise.all([
    db.invoice.findMany({
      where: { businessId, status: { in: ["SENT", "PARTIAL", "OVERDUE"] } },
      select: { grandTotalPence: true, status: true, payments: { select: { amountPence: true, status: true } } },
    }),
    db.invoice.findMany({
      where: { businessId, status: "OVERDUE", grandTotalPence: { not: null }, dueAt: { not: null } },
      select: { id: true, invoiceNumber: true, client: { select: { name: true, companyName: true } }, grandTotalPence: true, dueAt: true, payments: { select: { amountPence: true, status: true } } },
    }),
    db.invoice.findMany({ where: { businessId }, orderBy: { updatedAt: "desc" }, take: 5, include: INVOICE_INCLUDE }),
    db.invoicePayment.findMany({
      where: {
        invoice: { businessId },
        receivedAt: { gte: new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000) },
      },
      select: {
        id: true,
        amountPence: true,
        method: true,
        reference: true,
        status: true,
        receivedAt: true,
        invoice: { select: { id: true, invoiceNumber: true, clientId: true, client: { select: { name: true, companyName: true } } } },
      },
      orderBy: { receivedAt: "desc" },
    }),
  ]);

  const outstandingPence = unpaidRows.reduce((a, i) => {
    const paid = sumPayments(i.payments);
    return a + Math.max(Number(i.grandTotalPence ?? 0) - paid, 0);
  }, 0);

  const overdueInvoices = overdueRows.map((i) => {
    const paid = sumPayments(i.payments);
    return {
      id: i.id,
      invoiceNumber: i.invoiceNumber,
      client: i.client,
      outstandingPence: Math.max(Number(i.grandTotalPence ?? 0) - paid, 0),
      dueAt: i.dueAt ? i.dueAt.toISOString() : null,
    };
  });

  // "Paid to date" is the true sum of every recorded payment (partial payments
  // on PARTIAL invoices included) — not just the totals of PAID invoices.
  // Excludes bounced payments (HMRC: bounced cheques do not count as received).
  const paidPence = sumPayments(payments);

  // Exclude bounced payments from aggregates (HMRC: bounced cheques do not count)
  const activePayments = payments.filter((p) => p.status !== "BOUNCED");

  const aggregates: Array<PaymentAggregate> = activePayments.map((p) => ({
    paymentId: p.id,
    amountPence: Number(p.amountPence),
    receivedAt: p.receivedAt,
    invoiceId: p.invoice.id,
    invoiceNumber: p.invoice.invoiceNumber,
    clientId: p.invoice.clientId,
    clientName: p.invoice.client ? p.invoice.client.companyName || p.invoice.client.name : "No client",
    method: p.method,
  }));

  const now = new Date();
  const quarterly = bucketPaymentsByQuarter(aggregates, now);
  const thisQuarterPence = quarterly[quarterly.length - 1]?.totalPence ?? 0;
  const lastQuarterPence = quarterly[quarterly.length - 2]?.totalPence ?? 0;
  const pctChange = lastQuarterPence > 0 ? Math.round(((thisQuarterPence - lastQuarterPence) / lastQuarterPence) * 100) : null;

  return {
    outstandingPence,
    paidPence,
    overdueCount: overdueInvoices.filter((i) => i.outstandingPence > 0).length,
    overduePence: overdueInvoices.reduce((a, i) => a + i.outstandingPence, 0),
    recent: recent.map(serializeInvoice),
    overdueInvoices,
    payments: {
      quarterly,
      thisQuarterPence,
      lastQuarterPence,
      pctChange,
      recent: aggregates.slice(0, 6).map((p) => ({ ...p, receivedAt: p.receivedAt.toISOString() })),
      topPayers: topPayersFor(aggregates, now),
      methodSplit: methodSplitFor(aggregates, now),
    } satisfies PaymentsDashboardDto,
  };
}
