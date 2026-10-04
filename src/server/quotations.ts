import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { resolveBusiness } from "@/server/businesses";
import { NOTIFICATION_TYPES, notifyAssignedUser } from "@/server/notifications";
import { renderQuoteNumber } from "@/lib/calc/numbering";
import { computeBreakdown } from "@/lib/calc/quote";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";
import { addDays } from "@/lib/utils";
import { log } from "@/lib/log";
import { retainUntilFor as retentionDate } from "@/lib/retention";
import { sendQuoteAcceptedConfirmation } from "@/server/email";
import type { Prisma, QuoteStatus } from "@prisma/client";
import { stringifyAttributes } from "@/lib/spec";
import {
  type QuotePatch,
  type QuoteLineItemInput,
  QUOTE_INCLUDE,
  serializeQuote,
} from "@/server/quotations-types";
import { RETAIN_REJECTED_QUOTES_YEARS } from "@/server/quotations-gdpr";
import { dispatchWebhookEvent } from "@/server/webhooks";

// Re-export for external consumers
export type { QuoteDto, QuotePatch, QuoteLineItemInput, QuoteListOptions, LineItemDto } from "@/server/quotations-types";
export { serializeQuote } from "@/server/quotations-types";
export { listQuotations, getDashboardStats, getUserMetrics, listAcceptedQuotations, getInvoiceUserMetrics } from "@/server/quotations-dashboard";
export { RETAIN_REJECTED_QUOTES_YEARS, rejectedQuotePastRetention, purgeRetiredQuoteData } from "@/server/quotations-gdpr";

/**
 * Quotation service — the core of the product.
 *
 * Rules that are enforced here (never anywhere else):
 *  - every query is tenant-scoped to the owner's business
 *  - quote numbers are assigned inside a transaction (unique per business)
 *  - all totals are computed by the deterministic engine, never by clients
 *  - `question` — see recompute, which is the only writer of *Pence columns
 */

/**
 * Look up just the quote number of a source quotation (for re-quote indicator).
 * Returns null if the source doesn't exist or isn't accessible.
 */
export async function getSourceQuoteNumber(businessId: string, sourceId: string): Promise<string | null> {
  const row = await db.quotation.findFirst({
    where: { id: sourceId, businessId },
    select: { quoteNumber: true },
  });
  return row?.quoteNumber ?? null;
}

// ----------------------------------------------------------------------------
// Creation / retrieval
// ----------------------------------------------------------------------------

export async function createQuoteDraft(ownerId: string, opts: { clientId?: string | null; title?: string } = {}) {
  const { businessId, settings } = await resolveBusiness(ownerId);

  const result = await db.$transaction(async (tx) => {
    // Atomic increment — Postgres row lock serialises concurrent creators.
    const { quoteSeq: seq } = await tx.business
      .update({
        where: { id: businessId },
        data: { quoteSeq: { increment: 1 } },
        select: { quoteSeq: true },
      })
      .catch((e: unknown) => {
        if (e && typeof e === "object" && "code" in e && e.code === "P2025") {
          throw new ApiError("No business profile found", 404);
        }
        throw e;
      });
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);

    if (opts.clientId) {
      const ok = await tx.client.findFirst({ where: { id: opts.clientId, businessId, deletedAt: null }, select: { id: true } });
      if (!ok) throw new ApiError("Client not found", 404);
    }

    const quote = await tx.quotation.create({
      data: {
        businessId,
        organizationId: null,
        clientId: opts.clientId || null,
        quoteNumber,
        title: opts.title?.trim() || "New quotation",
        currency: settings.currency,
        vatRateBp: settings.vatRateBp,
        labourMarkupBp: settings.defaultLabourMarkupBp,
        materialMarkupBp: settings.defaultMaterialMarkupBp,
        overheadPctBp: settings.defaultOverheadPctBp,
        profitPctBp: settings.defaultProfitPctBp,
        contingencyPctBp: settings.defaultContingencyPctBp,
        discountType: settings.defaultDiscountType,
        discountValueBp: settings.defaultDiscountValueBp,
        paymentTerms: settings.paymentTerms || "Payment due within 14 days of the quotation issue date.",
        validityDays: settings.validityDays,
        validUntil: addDays(new Date(), settings.validityDays || 30),
        revision: 1,
        createdById: ownerId,
      },
      include: QUOTE_INCLUDE,
    });
    return serializeQuote(quote);
  });

  dispatchWebhookEvent(businessId, "quotation.created", result.id).catch(() => {});
  return result;
}

export async function getQuoteForOwner(ownerId: string, businessId: string, quoteId: string) {
  const quote = await db.quotation.findFirst({
    where: { id: quoteId, businessId },
    include: QUOTE_INCLUDE,
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  return serializeQuote(quote);
}

// ----------------------------------------------------------------------------
// Updates (fields + line items) and recomputation
// ----------------------------------------------------------------------------

/** QuotePatch keys that feed into the totals calculation. */
const PRICING_FIELDS = [
  "vatRateBp",
  "labourMarkupBp",
  "materialMarkupBp",
  "overheadPctBp",
  "profitPctBp",
  "contingencyPctBp",
  "discountType",
  "discountValueBp",
] as const satisfies ReadonlyArray<keyof QuotePatch>;

export async function updateQuote(
  businessId: string,
  quoteId: string,
  patch: QuotePatch,
  lineItems: QuoteLineItemInput[] | undefined,
  ownerId: string,
) {
  let scopeCreepWarning: string | null = null;
  const result = await db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    // Block edits on terminal-state quotations
    if (quote.status === "ARCHIVED" || quote.status === "REJECTED" || quote.status === "EXPIRED") {
      throw new ApiError(
        `A ${quote.status.toLowerCase()} quotation cannot be edited — duplicate it instead.`,
        409,
      );
    }

    // Scope creep warning: changing line items on an accepted quote
    if (lineItems !== undefined && (quote.status === "ACCEPTED" || quote.status === "SENT")) {
      scopeCreepWarning = "This quotation has been accepted. Adding or modifying items should be done via a Variation Order to maintain a clear audit trail and comply with consumer contract regulations.";
    }

    const data: Prisma.QuotationUpdateInput = { updatedByUser: { connect: { id: ownerId } } };
    if (patch.clientId !== undefined) {
      if (patch.clientId) {
        const ok = await tx.client.findFirst({
          where: { id: patch.clientId, businessId, deletedAt: null },
          select: { id: true },
        });
        if (!ok) throw new ApiError("Client not found", 404);
        data.client = { connect: { id: patch.clientId } };
      } else {
        data.client = { disconnect: true };
      }
    }
    if (patch.title !== undefined) data.title = patch.title;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.tradeType !== undefined) data.tradeType = patch.tradeType;
    if (patch.specJson !== undefined) data.specJson = patch.specJson;
    if (patch.siteAddressLine1 !== undefined) data.siteAddressLine1 = patch.siteAddressLine1;
    if (patch.siteAddressLine2 !== undefined) data.siteAddressLine2 = patch.siteAddressLine2;
    if (patch.siteCity !== undefined) data.siteCity = patch.siteCity;
    if (patch.sitePostcode !== undefined) data.sitePostcode = patch.sitePostcode;
    if (patch.siteContact !== undefined) data.siteContact = patch.siteContact;
    if (patch.startDate !== undefined) data.startDate = patch.startDate;
    if (patch.completionDate !== undefined) data.completionDate = patch.completionDate;
    if (patch.numWorkers !== undefined) data.numWorkers = patch.numWorkers;
    if (patch.estimatedManHours !== undefined) data.estimatedManHours = patch.estimatedManHours;
    if (patch.workingHours !== undefined) data.workingHours = patch.workingHours;
    if (patch.scheduleNotes !== undefined) data.scheduleNotes = patch.scheduleNotes;
    if (patch.vatRateBp !== undefined) data.vatRateBp = patch.vatRateBp;
    if (patch.labourMarkupBp !== undefined) data.labourMarkupBp = patch.labourMarkupBp;
    if (patch.materialMarkupBp !== undefined) data.materialMarkupBp = patch.materialMarkupBp;
    if (patch.overheadPctBp !== undefined) data.overheadPctBp = patch.overheadPctBp;
    if (patch.profitPctBp !== undefined) data.profitPctBp = patch.profitPctBp;
    if (patch.contingencyPctBp !== undefined) data.contingencyPctBp = patch.contingencyPctBp;
    if (patch.discountType !== undefined) data.discountType = patch.discountType;
    if (patch.discountValueBp !== undefined) data.discountValueBp = patch.discountValueBp;
    if (patch.paymentTerms !== undefined) data.paymentTerms = patch.paymentTerms;
    if (patch.validityDays !== undefined) data.validityDays = patch.validityDays;
    if (patch.validUntil !== undefined) data.validUntil = patch.validUntil;
    if (patch.scopeOfWork !== undefined) data.scopeOfWork = patch.scopeOfWork;
    if (patch.methodStatement !== undefined) data.methodStatement = patch.methodStatement;
    if (patch.scheduleJson !== undefined) data.scheduleJson = patch.scheduleJson;
    if (patch.riskAssessmentJson !== undefined) data.riskAssessmentJson = patch.riskAssessmentJson;
    if (patch.assumptionsJson !== undefined) data.assumptionsJson = patch.assumptionsJson;
    if (patch.exclusionsJson !== undefined) data.exclusionsJson = patch.exclusionsJson;
    // New AI-drafted content flags the document for review and invalidates any
    // earlier review; clearing is only done by the review-ai endpoint.
    if (patch.aiWarningsJson) {
      data.aiWarningsJson = patch.aiWarningsJson;
      data.aiReviewedAt = null;
      data.aiReviewedBy = null;
    }
    if (patch.depositPercentBp !== undefined) data.depositPercentBp = patch.depositPercentBp;
    if (patch.paymentScheduleJson !== undefined) data.paymentScheduleJson = patch.paymentScheduleJson;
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

    const updated = await tx.quotation.update({ where: { id: quoteId }, data, include: QUOTE_INCLUDE });

    // Auto-bump revision when editing line items on a SENT or ACCEPTED quote
    // so the share link view and audit trail reflect the change. Bump first —
    // the update above already holds the quote-row lock — and key the snapshot
    // off the returned counter: reading `quote.revision` from the pre-lock
    // findFirst let a concurrent snapshotRevision (Send/Accept/Finalise) claim
    // the same (quotationId, revisionNumber) first, P2002-ing the autosave and
    // rolling back the whole edit.
    if (lineItems !== undefined && (quote.status === "SENT" || quote.status === "ACCEPTED")) {
      const locked = await tx.quotation.update({
        where: { id: quoteId },
        data: { revision: { increment: 1 }, updatedByUser: { connect: { id: ownerId } } },
        select: { revision: true },
      });
      await tx.quotationRevision.create({
        data: {
          quotationId: quoteId,
          revisionNumber: locked.revision - 1,
          dataJson: JSON.stringify({ lineItems, patch, scopeCreepWarning }),
          createdById: ownerId,
        },
      });
    }

    let finalQuote = updated;
    if (lineItems && lineItems.length >= 0) {
      await tx.quotationLineItem.deleteMany({ where: { quotationId: quoteId } });
      if (lineItems.length > 0) {
        await tx.quotationLineItem.createMany({
          data: lineItems.map((li, i) => ({
            quotationId: quoteId,
            category: li.category,
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence !== null && li.unitCostPence !== undefined ? BigInt(li.unitCostPence) : null,
            labourHours: li.labourHours,
            labourRatePencePerHour: li.labourRatePencePerHour !== null && li.labourRatePencePerHour !== undefined ? BigInt(li.labourRatePencePerHour) : null,
            markupBp: li.markupBp,
            sortOrder: i,
            isManual: li.isManual ?? true,
            isAiSuggested: li.isAiSuggested ?? false,
            isConfirmed: li.isConfirmed ?? true,
            attributesJson: li.attributes && li.attributes.length > 0 ? stringifyAttributes(li.attributes) : null,
          })),
        });
      }
      // Re-fetch so totals are computed from the just-written items, not the pre-patch set.
      const withItems = await tx.quotation.findFirst({
        where: { id: quoteId },
        include: QUOTE_INCLUDE,
      });
      if (!withItems) throw new ApiError("Quotation not found", 404);
      finalQuote = await applyTotals(tx, quoteId, withItems);
    } else if (PRICING_FIELDS.some((f) => patch[f] !== undefined)) {
      // Fields-only patch that touches pricing (VAT, markups, discount) must
      // recompute totals — otherwise the returned quote disagrees with its
      // own configuration (matches the invoice behaviour).
      const withItems = await tx.quotation.findFirst({
        where: { id: quoteId },
        include: QUOTE_INCLUDE,
      });
      if (!withItems) throw new ApiError("Quotation not found", 404);
      finalQuote = await applyTotals(tx, quoteId, withItems);
    }

    return { ...serializeQuote(finalQuote), scopeCreepWarning };
  });

  // Emit notification for assignment change (best-effort, after transaction commits)
  if (patch.assignedToId !== undefined && patch.assignedToId) {
    notifyAssignedUser({
      businessId,
      userId: patch.assignedToId,
      actorId: ownerId,
      type: NOTIFICATION_TYPES.QUOTATION_ASSIGNED,
      title: "Quotation assigned to you",
      body: `You have been assigned to a quotation.`,
      resourceType: "quotation",
      resourceId: quoteId,
    });
  }

  return result;
}

async function applyTotals(
  tx: Prisma.TransactionClient,
  quoteId: string,
  current: Prisma.QuotationGetPayload<{ include: typeof QUOTE_INCLUDE }>,
) {
  const items = current.lineItems;
  const config: CalcConfig = {
    vatRateBp: current.vatRateBp,
    labourMarkupBp: current.labourMarkupBp,
    materialMarkupBp: current.materialMarkupBp,
    overheadPctBp: current.overheadPctBp,
    profitPctBp: current.profitPctBp,
    contingencyPctBp: current.contingencyPctBp,
    discountType: current.discountType,
    discountValueBp: current.discountValueBp,
  };
  const inputs: CalcLineItemInput[] = items.map((li) => ({
    category: li.category,
    quantity: li.quantity,
    unit: li.unit,
    unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
    labourHours: li.labourHours,
    labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
    markupBp: li.markupBp,
    isConfirmed: li.isConfirmed,
  }));
  const b = computeBreakdown(inputs, config);

  await tx.quotation.update({
    where: { id: quoteId },
    data: {
      labourSubtotalPence: BigInt(b.labourSubtotalPence),
      materialSubtotalPence: BigInt(b.materialSubtotalPence),
      equipmentSubtotalPence: BigInt(b.equipmentSubtotalPence),
      subcontractorSubtotalPence: BigInt(b.subcontractorSubtotalPence),
      travelSubtotalPence: BigInt(b.travelSubtotalPence),
      disposalSubtotalPence: BigInt(b.disposalSubtotalPence),
      otherSubtotalPence: BigInt(b.otherSubtotalPence),
      markupTotalPence: BigInt(b.markupTotalPence),
      overheadPence: BigInt(b.overheadPence),
      contingencyPence: BigInt(b.contingencyPence),
      discountPence: BigInt(b.discountPence),
      netSubtotalPence: BigInt(b.netSubtotalPence),
      vatAmountPence: BigInt(b.vatAmountPence),
      grandTotalPence: BigInt(b.grandTotalPence),
      estimatedProfitPence: BigInt(b.profitPence),
      estimateProfitMarginBp: b.estimateProfitMarginBp,
      isComputed: true,
    },
  });

  const fresh = await tx.quotation.findFirst({
    where: { id: quoteId },
    include: QUOTE_INCLUDE,
  });
  if (!fresh) throw new ApiError("Quotation not found", 404);

  // enrich per-line-item cached totals
  const byId = new Map(items.map((li, i) => [li.id, i]));
  const freshItems = fresh.lineItems;
  const updates: Array<Prisma.PrismaPromise<unknown>> = [];
  freshItems.forEach((li, index) => {
    const resultIndex = byId.get(li.id);
    if (resultIndex === undefined) return;
    const r = b.itemResults[resultIndex];
    if (!r) return;
    updates.push(
      tx.quotationLineItem.update({
        where: { id: li.id },
        data: { subtotalPence: BigInt(r.amountPence), totalPence: BigInt(r.totalPence), sortOrder: index },
      }),
    );
  });
  if (updates.length) await Promise.all(updates);

  const final = await tx.quotation.findFirst({
    where: { id: quoteId },
    include: QUOTE_INCLUDE,
  });
  if (!final) throw new ApiError("Quotation not found", 404);
  return final;
}

// ----------------------------------------------------------------------------
// Revisions
// ----------------------------------------------------------------------------

export async function snapshotRevision(businessId: string, quoteId: string, createdById: string, dataJson: unknown) {
  await db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);
    // Take the quote-row lock and consume the revision counter in one UPDATE
    // (writers must always lock the quote row before touching QuotationRevision
    // — same order as updateQuote, or the two can deadlock on the unique index).
    // Reading `quote.revision` from the pre-lock findFirst above let a
    // concurrent updateQuote bump the counter first and P2002 the snapshot.
    const locked = await tx.quotation.update({
      where: { id: quoteId },
      data: { revision: { increment: 1 }, updatedByUser: { connect: { id: createdById } } },
      select: { revision: true },
    });
    await tx.quotationRevision.create({
      data: {
        quotationId: quoteId,
        revisionNumber: locked.revision - 1,
        dataJson: JSON.stringify(dataJson),
        createdById,
      },
    });
  });
}

export async function listRevisionSnapshots(ownerId: string, businessId: string, quoteId: string) {
  const quote = await db.quotation.findFirst({ where: { id: quoteId, businessId }, select: { id: true } });
  if (!quote) throw new ApiError("Quotation not found", 404);
  return db.quotationRevision.findMany({
    where: { quotationId: quoteId, quotation: { businessId } },
    orderBy: { revisionNumber: "desc" },
    take: 50,
    select: { revisionNumber: true, createdAt: true, createdById: true, dataJson: true },
  });
}

// ----------------------------------------------------------------------------
// Copy helpers (shared between duplicateQuote and requoteQuote)
// ----------------------------------------------------------------------------

/**
 * Core logic for creating a new DRAFT quotation from an existing source.
 * `duplicateQuote` passes `keepContent: false` (clears content fields);
 * `requoteQuote` passes `keepContent: true` and an optional title transform.
 */
async function copyQuoteToDraft(
  ownerId: string,
  quoteId: string,
  opts: { keepContent?: boolean; transformTitle?: (t: string) => string; requireNonArchived?: boolean } = {},
) {
  const { businessId, settings } = await resolveBusiness(ownerId);
  const result = await db.$transaction(async (tx) => {
    const source = await tx.quotation.findFirst({ where: { id: quoteId, businessId }, include: { lineItems: true } });
    if (!source) throw new ApiError("Quotation not found", 404);
    if (opts.requireNonArchived && source.status === "ARCHIVED") {
      throw new ApiError("Cannot re-quote an archived quotation — duplicate it instead.", 409);
    }

    const { quoteSeq: seq } = await tx.business
      .update({
        where: { id: businessId },
        data: { quoteSeq: { increment: 1 } },
        select: { quoteSeq: true },
      })
      .catch((e: unknown) => {
        if (e && typeof e === "object" && "code" in e && e.code === "P2025") {
          throw new ApiError("No business profile found", 404);
        }
        throw e;
      });
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);
    const title = opts.transformTitle ? opts.transformTitle(source.title) : source.title;

    const copy = await tx.quotation.create({
      data: {
        businessId,
        organizationId: null,
        clientId: source.clientId,
        quoteNumber,
        status: "DRAFT",
        sourceQuotationId: source.id,
        title,
        description: source.description,
        tradeType: source.tradeType,
        specJson: source.specJson,
        siteAddressLine1: source.siteAddressLine1,
        siteAddressLine2: source.siteAddressLine2,
        siteCity: source.siteCity,
        sitePostcode: source.sitePostcode,
        siteContact: source.siteContact,
        startDate: source.startDate,
        completionDate: source.completionDate,
        numWorkers: source.numWorkers,
        estimatedManHours: source.estimatedManHours,
        workingHours: source.workingHours,
        scheduleNotes: source.scheduleNotes,
        currency: source.currency,
        vatRateBp: source.vatRateBp,
        labourMarkupBp: source.labourMarkupBp,
        materialMarkupBp: source.materialMarkupBp,
        overheadPctBp: source.overheadPctBp,
        profitPctBp: source.profitPctBp,
        contingencyPctBp: source.contingencyPctBp,
        discountType: source.discountType,
        discountValueBp: source.discountValueBp,
        paymentTerms: source.paymentTerms,
        validityDays: source.validityDays,
        validUntil: addDays(new Date(), source.validityDays || 30),
        summary: opts.keepContent ? source.summary : null,
        scopeOfWork: opts.keepContent ? source.scopeOfWork : null,
        scheduleJson: opts.keepContent ? source.scheduleJson : null,
        methodStatement: opts.keepContent ? source.methodStatement : null,
        riskAssessmentJson: opts.keepContent ? source.riskAssessmentJson : null,
        assumptionsJson: opts.keepContent ? source.assumptionsJson : null,
        exclusionsJson: opts.keepContent ? source.exclusionsJson : null,
        aiWarningsJson: null,
        revision: 1,
        createdById: ownerId,
      },
      include: { lineItems: true, client: true },
    });

    if (source.lineItems.length > 0) {
      await tx.quotationLineItem.createMany({
        data: source.lineItems.map((li, i) => ({
          quotationId: copy.id,
          category: li.category,
          description: li.description,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: li.unitCostPence,
          labourHours: li.labourHours,
          labourRatePencePerHour: li.labourRatePencePerHour,
          markupBp: li.markupBp,
          sortOrder: i,
          isManual: li.isManual,
          isAiSuggested: false,
          isConfirmed: li.isConfirmed,
          attributesJson: li.attributesJson,
        })),
      });
    }

    const full = await tx.quotation.findFirst({ where: { id: copy.id }, include: QUOTE_INCLUDE });
    if (!full) throw new ApiError("Quotation not found", 404);
    const withTotals = await applyTotals(tx, copy.id, full);
    return serializeQuote(withTotals);
  });

  dispatchWebhookEvent(businessId, "quotation.created", result.id).catch(() => {});
  return result;
}

// ----------------------------------------------------------------------------
// Duplicate
// ----------------------------------------------------------------------------

export async function duplicateQuote(ownerId: string, quoteId: string) {
  return copyQuoteToDraft(ownerId, quoteId, { keepContent: false });
}

// ----------------------------------------------------------------------------
// Re-quote (from rejected)
// ----------------------------------------------------------------------------

/**
 * Create a new DRAFT quotation from a rejected (or any non-archived) quote.
 * The new quote is linked to the original via `sourceQuotationId` and carries
 * a fresh quote number.  The original quote is left untouched for audit trail.
 */
export async function requoteQuote(ownerId: string, quoteId: string) {
  return copyQuoteToDraft(ownerId, quoteId, {
    keepContent: true,
    requireNonArchived: true,
    transformTitle: (t) => (t.startsWith("Re: ") ? t : `Re: ${t}`),
  });
}

// ----------------------------------------------------------------------------
// Status
// ----------------------------------------------------------------------------

/** Assert that a quotation has no unreviewed AI content. */
async function assertQuoteAiReviewed(
  tx: Prisma.TransactionClient,
  quoteId: string,
) {
  const quote = await tx.quotation.findFirst({
    where: { id: quoteId },
    select: { aiWarningsJson: true },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  if (quote.aiWarningsJson) {
    throw new ApiError(
      "This quotation contains AI-drafted content that has not been reviewed. Review it before sending.",
      409,
    );
  }
  const pending = await tx.quotationLineItem.count({
    where: { quotationId: quoteId, isAiSuggested: true, isConfirmed: false },
  });
  if (pending > 0) {
    throw new ApiError(
      `This quotation has ${pending} AI-suggested line item${pending === 1 ? "" : "s"} that ${pending === 1 ? "has" : "have"} not been reviewed. Confirm or remove them before sending.`,
      409,
    );
  }
}

export async function setQuoteStatus(businessId: string, quoteId: string, status: QuoteStatus, ownerId: string) {
  const txResult = await db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    if (quote.status === "ARCHIVED" && status !== "ARCHIVED") {
      throw new ApiError("An archived quotation cannot change status — duplicate it instead.", 409);
    }

    // Enforce valid status transitions.
    const validTransitions: Record<QuoteStatus, QuoteStatus[]> = {
      DRAFT: ["SENT", "ARCHIVED"],
      SENT: ["ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"],
      ACCEPTED: ["ARCHIVED"],
      REJECTED: ["ARCHIVED"],
      EXPIRED: ["ARCHIVED"],
      ARCHIVED: [],
    };
    if (!validTransitions[quote.status]?.includes(status)) {
      throw new ApiError(
        `Cannot change quotation from ${quote.status} to ${status}.`,
        409,
      );
    }

    // AI review gate: never send a quotation with unconfirmed AI-suggested items.
    if (status === "SENT") {
      await assertQuoteAiReviewed(tx, quoteId);
    }

    const now = new Date();
    const data: Prisma.QuotationUpdateInput = { status, updatedByUser: { connect: { id: ownerId } } };

    // Sending also records the issue date if not yet set, and starts the
    // validity window (expires `validityDays` after the quote is issued).
    if (status === "SENT") {
      data.sentAt = now;
      data.issuedAt = quote.issuedAt ?? now;
      data.validUntil = addDays(now, quote.validityDays || 30);
    } else if (status === "ACCEPTED") {
      data.acceptedAt = now;
      data.issuedAt = quote.issuedAt ?? now;
    } else if (status === "REJECTED") {
      data.rejectedAt = now;
      // UK GDPR storage limitation: rejected quotations keep their client data
      // for the re-quote / dispute window, then the operator purge anonymises.
      data.retainedUntil = retentionDate(now, RETAIN_REJECTED_QUOTES_YEARS);
    } else if (status === "EXPIRED") {
      data.expiredAt = now;
    } else if (status === "ARCHIVED") {
      data.archivedAt = now;
    }
    const updated = await tx.quotation.update({
      where: { id: quoteId },
      data,
      include: QUOTE_INCLUDE,
    });
    const result = serializeQuote(updated);

    // Fire-and-forget: send acceptance confirmation to client
    if (status === "ACCEPTED" && result.client?.email) {
      sendQuoteAcceptedConfirmation(
        businessId,
        result.quoteNumber,
        result.client.email,
        result.client.companyName || result.client.name,
        result.grandTotalPence,
      ).catch((e) => log("warn", "fire_and_forget.email_failed", { context: "quote_accepted_confirmation", error: e instanceof Error ? e.message : String(e) }));
    }

    return { result, assignedToId: quote.assignedToId, prevStatus: quote.status, quoteNumber: quote.quoteNumber };
  });

  // Fire-and-forget: notify the assigned user of the status change (after transaction commits)
  if (txResult.assignedToId && txResult.assignedToId !== ownerId) {
    notifyAssignedUser({
      businessId,
      userId: txResult.assignedToId,
      actorId: ownerId,
      type: NOTIFICATION_TYPES.QUOTATION_STATUS_CHANGED,
      title: `Quotation ${txResult.quoteNumber} status changed`,
      body: `Status changed from ${txResult.prevStatus} to ${status}.`,
      resourceType: "quotation",
      resourceId: quoteId,
    });
  }

  // Fire-and-forget: dispatch webhook event for status changes
  const webhookEvent = `quotation.${status.toLowerCase()}` as "quotation.sent" | "quotation.accepted" | "quotation.rejected";
  if (webhookEvent === "quotation.sent" || webhookEvent === "quotation.accepted" || webhookEvent === "quotation.rejected") {
    dispatchWebhookEvent(businessId, webhookEvent, quoteId).catch(() => {});
  }

  // Fire-and-forget: start follow-up chasers on send, stop them as soon as
  // the quote leaves SENT (dynamic import avoids a reminders↔quotations cycle;
  // the daily sweep also lazily schedules, so a miss here self-heals).
  if (status === "SENT") {
    void import("@/server/reminders")
      .then((m) => m.scheduleFollowUpsForQuotation(businessId, quoteId))
      .catch((e) =>
        log("warn", "fire_and_forget.reminder_schedule_failed", {
          context: "quote_followup_schedule",
          error: e instanceof Error ? e.message : String(e),
        }),
      );
  } else {
    void import("@/server/reminders")
      .then((m) => m.cancelFollowUpsForQuotation(quoteId))
      .catch((e) =>
        log("warn", "fire_and_forget.reminder_cancel_failed", {
          context: "quote_followup_cancel",
          error: e instanceof Error ? e.message : String(e),
        }),
      );
  }

  return txResult.result;
}

/**
 * Record the owner's review of AI-drafted content: clears the pending flag and
 * stamps the audit trail. Idempotent — a document with no pending warnings is
 * returned unchanged.
 */
export async function markQuoteAiReviewed(businessId: string, quoteId: string, ownerId: string) {
  return db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    if (!quote.aiWarningsJson) {
      const current = await tx.quotation.findFirst({ where: { id: quoteId }, include: QUOTE_INCLUDE });
      if (!current) throw new ApiError("Quotation not found", 404);
      return serializeQuote(current);
    }

    const updated = await tx.quotation.update({
      where: { id: quoteId },
      data: { aiWarningsJson: null, aiReviewedAt: new Date(), aiReviewedBy: ownerId, updatedByUser: { connect: { id: ownerId } } },
      include: QUOTE_INCLUDE,
    });
    return serializeQuote(updated);
  });
}