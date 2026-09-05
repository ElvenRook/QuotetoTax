import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessWithSettings } from "@/server/businesses";
import { renderQuoteNumber } from "@/lib/calc/numbering";
import { computeBreakdown } from "@/lib/calc/quote";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";
import { retainUntilFor as retentionDate } from "@/lib/retention";
import { sendQuoteAcceptedConfirmation } from "@/server/email";
import type { LineItemCategory, Prisma, DiscountType, QuoteStatus } from "@prisma/client";
import { parseAttributes, parseSpecFields, stringifyAttributes, type SpecAttribute, type SpecField } from "@/lib/spec";

/** Rejected quotations keep their client data for this long after rejection
 *  (re-quote / dispute window), then the operator purge anonymises them. */
const RETAIN_REJECTED_QUOTES_YEARS = 1;

/**
 * Quotation service — the core of the product.
 *
 * Rules that are enforced here (never anywhere else):
 *  - every query is tenant-scoped to the owner's business
 *  - quote numbers are assigned inside a transaction (unique per business)
 *  - all totals are computed by the deterministic engine, never by clients
 *  - `question` — see recompute, which is the only writer of *Pence columns
 */

// ----------------------------------------------------------------------------
// Serialization (Prisma BigInt -> plain numbers for the client)
// ----------------------------------------------------------------------------

export interface LineItemDto {
  id: string;
  category: LineItemCategory;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  sortOrder: number;
  isManual: boolean;
  isAiSuggested: boolean;
  isConfirmed: boolean;
  subtotalPence: number | null;
  totalPence: number | null;
  attributes: SpecAttribute[];
}

export interface QuoteDto {
  id: string;
  businessId: string;
  clientId: string | null;
  quoteNumber: string;
  status: QuoteStatus;
  sourceQuotationId: string | null;
  title: string;
  description: string;
  tradeType: string | null;
  specFields: SpecField[];
  siteAddressLine1: string | null;
  siteAddressLine2: string | null;
  siteCity: string | null;
  sitePostcode: string | null;
  siteContact: string | null;
  startDate: string | null;
  completionDate: string | null;
  numWorkers: number | null;
  estimatedManHours: number | null;
  workingHours: string | null;
  scheduleNotes: string | null;

  currency: string;
  vatRateBp: number;
  labourMarkupBp: number;
  materialMarkupBp: number;
  overheadPctBp: number;
  profitPctBp: number;
  contingencyPctBp: number;
  discountType: DiscountType;
  discountValueBp: number;
  paymentTerms: string;
  validityDays: number;
  validUntil: string | null;

  summary: string | null;
  scopeOfWork: string | null;
  scheduleJson: string | null;
  methodStatement: string | null;
  riskAssessmentJson: string | null;
  assumptionsJson: string | null;
  exclusionsJson: string | null;
  aiWarningsJson: string | null;

  labourSubtotalPence: number | null;
  materialSubtotalPence: number | null;
  equipmentSubtotalPence: number | null;
  subcontractorSubtotalPence: number | null;
  travelSubtotalPence: number | null;
  disposalSubtotalPence: number | null;
  otherSubtotalPence: number | null;
  markupTotalPence: number | null;
  overheadPence: number | null;
  contingencyPence: number | null;
  discountPence: number | null;
  netSubtotalPence: number | null;
  vatAmountPence: number | null;
  grandTotalPence: number | null;
  estimatedProfitPence: number | null;
  estimateProfitMarginBp: number | null;
  isComputed: boolean;

  revision: number;
  issuedAt: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  expiredAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;

  client: { id: string; name: string; companyName: string | null; email: string | null; phone: string | null } | null;
  lineItems: LineItemDto[];
  // UK Consumer Contracts Regulations 2013
  earlyStartConsent: boolean;
  earlyStartConsentAt: string | null;
  earlyStartConsentIp: string | null;
  // Deposit & payment schedule
  depositPercentBp: number | null;
  paymentScheduleJson: string | null;
}

type QuoteRow = Prisma.QuotationGetPayload<{ include: { client: { select: { id: true; name: true; companyName: true; email: true; phone: true } }; lineItems: { orderBy: { sortOrder: "asc" } } } }>;

export function serializeQuote(q: QuoteRow): QuoteDto {
  return {
    id: q.id,
    businessId: q.businessId,
    clientId: q.clientId,
    quoteNumber: q.quoteNumber,
    status: q.status,
    sourceQuotationId: q.sourceQuotationId ?? null,
    title: q.title,
    description: q.description,
    tradeType: q.tradeType,
    specFields: parseSpecFields(q.specJson),
    siteAddressLine1: q.siteAddressLine1,
    siteAddressLine2: q.siteAddressLine2,
    siteCity: q.siteCity,
    sitePostcode: q.sitePostcode,
    siteContact: q.siteContact,
    startDate: q.startDate ? iso(q.startDate) : null,
    completionDate: q.completionDate ? iso(q.completionDate) : null,
    numWorkers: q.numWorkers,
    estimatedManHours: q.estimatedManHours,
    workingHours: q.workingHours,
    scheduleNotes: q.scheduleNotes,
    currency: q.currency,
    vatRateBp: q.vatRateBp,
    labourMarkupBp: q.labourMarkupBp,
    materialMarkupBp: q.materialMarkupBp,
    overheadPctBp: q.overheadPctBp,
    profitPctBp: q.profitPctBp,
    contingencyPctBp: q.contingencyPctBp,
    discountType: q.discountType,
    discountValueBp: q.discountValueBp,
    paymentTerms: q.paymentTerms,
    validityDays: q.validityDays,
    validUntil: q.validUntil ? iso(q.validUntil) : null,
    summary: q.summary,
    scopeOfWork: q.scopeOfWork,
    scheduleJson: q.scheduleJson,
    methodStatement: q.methodStatement,
    riskAssessmentJson: q.riskAssessmentJson,
    assumptionsJson: q.assumptionsJson,
    exclusionsJson: q.exclusionsJson,
    aiWarningsJson: q.aiWarningsJson,
    labourSubtotalPence: toNum(q.labourSubtotalPence),
    materialSubtotalPence: toNum(q.materialSubtotalPence),
    equipmentSubtotalPence: toNum(q.equipmentSubtotalPence),
    subcontractorSubtotalPence: toNum(q.subcontractorSubtotalPence),
    travelSubtotalPence: toNum(q.travelSubtotalPence),
    disposalSubtotalPence: toNum(q.disposalSubtotalPence),
    otherSubtotalPence: toNum(q.otherSubtotalPence),
    markupTotalPence: toNum(q.markupTotalPence),
    overheadPence: toNum(q.overheadPence),
    contingencyPence: toNum(q.contingencyPence),
    discountPence: toNum(q.discountPence),
    netSubtotalPence: toNum(q.netSubtotalPence),
    vatAmountPence: toNum(q.vatAmountPence),
    grandTotalPence: toNum(q.grandTotalPence),
    estimatedProfitPence: toNum(q.estimatedProfitPence),
    estimateProfitMarginBp: q.estimateProfitMarginBp,
    isComputed: q.isComputed,
    revision: q.revision,
    issuedAt: q.issuedAt ? q.issuedAt.toISOString() : null,
    sentAt: q.sentAt ? q.sentAt.toISOString() : null,
    acceptedAt: q.acceptedAt ? q.acceptedAt.toISOString() : null,
    rejectedAt: q.rejectedAt ? q.rejectedAt.toISOString() : null,
    expiredAt: q.expiredAt ? q.expiredAt.toISOString() : null,
    archivedAt: q.archivedAt ? q.archivedAt.toISOString() : null,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
    client: q.client,
    lineItems: q.lineItems.map(serializeLineItem),
    earlyStartConsent: q.earlyStartConsent,
    earlyStartConsentAt: q.earlyStartConsentAt ? q.earlyStartConsentAt.toISOString() : null,
    earlyStartConsentIp: q.earlyStartConsentIp ?? null,
    depositPercentBp: q.depositPercentBp ?? null,
    paymentScheduleJson: q.paymentScheduleJson ?? null,
  };
}

function serializeLineItem(li: Prisma.QuotationLineItemGetPayload<Record<string, never>>): LineItemDto {
  return {
    id: li.id,
    category: li.category,
    description: li.description,
    quantity: li.quantity,
    unit: li.unit,
    unitCostPence: toNum(li.unitCostPence),
    labourHours: li.labourHours,
    labourRatePencePerHour: toNum(li.labourRatePencePerHour),
    markupBp: li.markupBp,
    sortOrder: li.sortOrder,
    isManual: li.isManual,
    isAiSuggested: li.isAiSuggested,
    isConfirmed: li.isConfirmed,
    subtotalPence: toNum(li.subtotalPence),
    totalPence: toNum(li.totalPence),
    attributes: parseAttributes(li.attributesJson),
  };
}

function toNum(v: bigint | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

function iso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Look up just the quote number of a source quotation (for re-quote indicator).
 * Returns null if the source doesn't exist or isn't accessible.
 */
export async function getSourceQuoteNumber(ownerId: string, sourceId: string): Promise<string | null> {
  const businessId = await tenantId(ownerId);
  const row = await db.quotation.findFirst({
    where: { id: sourceId, businessId },
    select: { quoteNumber: true },
  });
  return row?.quoteNumber ?? null;
}

const QUOTE_INCLUDE = {
  client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
  lineItems: { orderBy: { sortOrder: "asc" as const } },
};

async function resolveBusiness(ownerId: string): Promise<{ businessId: string; settings: NonNullable<Awaited<ReturnType<typeof getBusinessWithSettings>>>["settings"] }> {
  const biz = await getBusinessWithSettings(ownerId);
  if (!biz || !biz.settings) throw new ApiError("No business profile found", 404);
  return { businessId: biz.id, settings: biz.settings };
}

// ----------------------------------------------------------------------------
// Creation / retrieval
// ----------------------------------------------------------------------------

export async function createQuoteDraft(ownerId: string, opts: { clientId?: string | null; title?: string } = {}) {
  const { businessId, settings } = await resolveBusiness(ownerId);

  return db.$transaction(async (tx) => {
    // Serialise the sequence inside the write transaction (single-writer SQLite).
    const business = await tx.business.findUnique({ where: { id: businessId } });
    if (!business) throw new ApiError("No business profile found", 404);
    const seq = business.quoteSeq + 1;
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);

    if (opts.clientId) {
      const ok = await tx.client.findFirst({ where: { id: opts.clientId, businessId, deletedAt: null }, select: { id: true } });
      if (!ok) throw new ApiError("Client not found", 404);
    }

    const quote = await tx.quotation.create({
      data: {
        businessId,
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
    await tx.business.update({ where: { id: businessId }, data: { quoteSeq: seq } });
    return serializeQuote(quote);
  });
}

export async function getQuoteForOwner(ownerId: string, quoteId: string) {
  const businessId = await tenantId(ownerId);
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

export interface QuotePatch {
  clientId?: string | null;
  title?: string;
  description?: string;
  tradeType?: string | null;
  specJson?: string | null;
  siteAddressLine1?: string | null;
  siteAddressLine2?: string | null;
  siteCity?: string | null;
  sitePostcode?: string | null;
  siteContact?: string | null;
  startDate?: Date | null;
  completionDate?: Date | null;
  numWorkers?: number | null;
  estimatedManHours?: number | null;
  workingHours?: string | null;
  scheduleNotes?: string | null;
  vatRateBp?: number;
  labourMarkupBp?: number;
  materialMarkupBp?: number;
  overheadPctBp?: number;
  profitPctBp?: number;
  contingencyPctBp?: number;
  discountType?: DiscountType;
  discountValueBp?: number;
  paymentTerms?: string;
  validityDays?: number;
  validUntil?: Date | null;
  scopeOfWork?: string | null;
  methodStatement?: string | null;
  scheduleJson?: string | null;
  riskAssessmentJson?: string | null;
  assumptionsJson?: string | null;
  exclusionsJson?: string | null;
  // AI flagging — settable to a non-empty JSON string only (never cleared via PATCH).
  aiWarningsJson?: string | null;
  depositPercentBp?: number | null;
  paymentScheduleJson?: string | null;
}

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
  ownerId: string,
  quoteId: string,
  patch: QuotePatch,
  lineItems?: QuoteLineItemInput[],
) {
  const businessId = await tenantId(ownerId);
  let scopeCreepWarning: string | null = null;
  return db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);

    // Scope creep warning: changing line items on an accepted quote
    if (lineItems !== undefined && (quote.status === "ACCEPTED" || quote.status === "SENT")) {
      scopeCreepWarning = "This quotation has been accepted. Adding or modifying items should be done via a Variation Order to maintain a clear audit trail and comply with consumer contract regulations.";
    }

    const data: Prisma.QuotationUpdateInput = { updatedByUserId: ownerId };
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

    const updated = await tx.quotation.update({ where: { id: quoteId }, data, include: QUOTE_INCLUDE });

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
// Line item input shape (validated upstream)
// ----------------------------------------------------------------------------

export interface QuoteLineItemInput {
  category: LineItemCategory;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  isManual?: boolean;
  isAiSuggested?: boolean;
  isConfirmed?: boolean;
  attributes?: SpecAttribute[];
}

// ----------------------------------------------------------------------------
// Revisions
// ----------------------------------------------------------------------------

export async function snapshotRevision(ownerId: string, quoteId: string, createdById: string, dataJson: unknown) {
  const businessId = await tenantId(ownerId);
  await db.$transaction(async (tx) => {
    const quote = await tx.quotation.findFirst({ where: { id: quoteId, businessId } });
    if (!quote) throw new ApiError("Quotation not found", 404);
    await tx.quotationRevision.create({
      data: {
        quotationId: quoteId,
        revisionNumber: quote.revision,
        dataJson: JSON.stringify(dataJson),
        createdById,
      },
    });
    await tx.quotation.update({
      where: { id: quoteId },
      data: { revision: { increment: 1 }, updatedByUserId: createdById },
    });
  });
}

export async function listRevisionSnapshots(ownerId: string, quoteId: string) {
  const businessId = await tenantId(ownerId);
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
// Duplicate
// ----------------------------------------------------------------------------

export async function duplicateQuote(ownerId: string, quoteId: string) {
  const { businessId, settings } = await resolveBusiness(ownerId);
  return db.$transaction(async (tx) => {
    const source = await tx.quotation.findFirst({ where: { id: quoteId, businessId }, include: { lineItems: true } });
    if (!source) throw new ApiError("Quotation not found", 404);

    const business = await tx.business.findUnique({ where: { id: businessId } });
    if (!business) throw new ApiError("No business profile found", 404);
    const seq = business.quoteSeq + 1;
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);

    const copy = await tx.quotation.create({
      data: {
        businessId,
        clientId: source.clientId,
        quoteNumber,
        status: "DRAFT",
        sourceQuotationId: source.id,
        title: source.title,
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
        summary: null,
        scopeOfWork: null,
        scheduleJson: null,
        methodStatement: null,
        riskAssessmentJson: null,
        assumptionsJson: null,
        exclusionsJson: null,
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
    await tx.business.update({ where: { id: businessId }, data: { quoteSeq: seq } });

    const full = await tx.quotation.findFirst({ where: { id: copy.id }, include: QUOTE_INCLUDE });
    if (!full) throw new ApiError("Quotation not found", 404);
    const withTotals = await applyTotals(tx, copy.id, full);
    return serializeQuote(withTotals);
  });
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
  const { businessId, settings } = await resolveBusiness(ownerId);
  return db.$transaction(async (tx) => {
    const source = await tx.quotation.findFirst({ where: { id: quoteId, businessId }, include: { lineItems: true } });
    if (!source) throw new ApiError("Quotation not found", 404);
    if (source.status === "ARCHIVED") {
      throw new ApiError("Cannot re-quote an archived quotation — duplicate it instead.", 409);
    }

    const business = await tx.business.findUnique({ where: { id: businessId } });
    if (!business) throw new ApiError("No business profile found", 404);
    const seq = business.quoteSeq + 1;
    const quoteNumber = renderQuoteNumber(settings.quoteNumberFormat, seq);

    // Prefix title with "Re: " if not already prefixed
    const reTitle = source.title.startsWith("Re: ") ? source.title : `Re: ${source.title}`;

    const copy = await tx.quotation.create({
      data: {
        businessId,
        clientId: source.clientId,
        quoteNumber,
        status: "DRAFT",
        sourceQuotationId: source.id,
        title: reTitle,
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
        summary: source.summary,
        scopeOfWork: source.scopeOfWork,
        scheduleJson: source.scheduleJson,
        methodStatement: source.methodStatement,
        riskAssessmentJson: source.riskAssessmentJson,
        assumptionsJson: source.assumptionsJson,
        exclusionsJson: source.exclusionsJson,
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
    await tx.business.update({ where: { id: businessId }, data: { quoteSeq: seq } });

    const full = await tx.quotation.findFirst({ where: { id: copy.id }, include: QUOTE_INCLUDE });
    if (!full) throw new ApiError("Quotation not found", 404);
    const withTotals = await applyTotals(tx, copy.id, full);
    return serializeQuote(withTotals);
  });
}

// ----------------------------------------------------------------------------
// Status
// ----------------------------------------------------------------------------

export async function setQuoteStatus(ownerId: string, quoteId: string, status: QuoteStatus) {
  const businessId = await tenantId(ownerId);
  return db.$transaction(async (tx) => {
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
      const pending = await tx.quotationLineItem.count({
        where: { quotationId: quoteId, isAiSuggested: true, isConfirmed: false },
      });
      if (pending > 0) {
        throw new ApiError(
          `This quotation has ${pending} AI-suggested line item${pending === 1 ? "" : "s"} that ${pending === 1 ? "has" : "have"} not been reviewed. Confirm or remove them before sending.`,
          409,
        );
      }
      if (quote.aiWarningsJson) {
        throw new ApiError(
          "This quotation contains AI-drafted content that has not been reviewed. Review it before sending.",
          409,
        );
      }
    }

    const now = new Date();
    const data: Prisma.QuotationUpdateInput = { status, updatedByUserId: ownerId };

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
      ).catch(() => {});
    }

    return result;
  });
}

/**
 * Record the owner's review of AI-drafted content: clears the pending flag and
 * stamps the audit trail. Idempotent — a document with no pending warnings is
 * returned unchanged.
 */
export async function markQuoteAiReviewed(ownerId: string, quoteId: string) {
  const businessId = await tenantId(ownerId);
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
      data: { aiWarningsJson: null, aiReviewedAt: new Date(), aiReviewedBy: ownerId, updatedByUserId: ownerId },
      include: QUOTE_INCLUDE,
    });
    return serializeQuote(updated);
  });
}

// ----------------------------------------------------------------------------
// Listing / dashboard
// ----------------------------------------------------------------------------

export interface QuoteListOptions {
  q?: string;
  status?: QuoteStatus;
  page?: number;
  limit?: number;
  sort?: "updated" | "created" | "value";
}

export async function listQuotations(ownerId: string, opts: QuoteListOptions = {}) {
  const businessId = await tenantId(ownerId);

  // Lazily sweep to EXPIRED so the home/history views are always truthful.
  await db.quotation.updateMany({
    where: {
      businessId,
      status: "SENT",
      validUntil: { lt: new Date() },
    },
    data: { status: "EXPIRED", expiredAt: { set: new Date() } },
  });

  const page = Math.max(opts.page ?? 1, 1);
  const limit = Math.min(opts.limit ?? 20, 100);
  const where: Prisma.QuotationWhereInput = {
    businessId,
    // Default view is the active list: archived quotations are hidden unless
    // the user explicitly filters for them (matches the archive/delete flow).
    ...(opts.status ? { status: opts.status } : { status: { not: "ARCHIVED" } }),
    ...(opts.q
      ? {
          OR: [
            { title: { contains: opts.q } },
            { quoteNumber: { contains: opts.q } },
            { description: { contains: opts.q } },
            { client: { is: { name: { contains: opts.q } } } },
            { client: { is: { companyName: { contains: opts.q } } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.QuotationOrderByWithRelationInput =
    opts.sort === "value"
      ? { grandTotalPence: "desc" }
      : opts.sort === "updated"
        ? { updatedAt: "desc" }
        : { createdAt: "desc" };

  const [items, total] = await Promise.all([
    db.quotation.findMany({
      where,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
      include: QUOTE_INCLUDE,
    }),
    db.quotation.count({ where }),
  ]);

  return {
    items: items.map(serializeQuote),
    total,
    page,
    limit,
  };
}

export async function getDashboardStats(ownerId: string) {
  const businessId = await tenantId(ownerId);
  await db.quotation.updateMany({
    where: { businessId, status: "SENT", validUntil: { lt: new Date() } },
    data: { status: "EXPIRED", expiredAt: { set: new Date() } },
  });

  const [byStatus, totalValue, acceptedValue, recent, invoicingDue] = await Promise.all([
    db.quotation.groupBy({
      by: ["status"],
      where: { businessId },
      _count: { _all: true },
    }),
    db.quotation.aggregate({
      where: { businessId, status: { in: ["SENT", "ACCEPTED", "REJECTED", "EXPIRED"] }, grandTotalPence: { not: null } },
      _sum: { grandTotalPence: true },
    }),
    db.quotation.aggregate({
      where: { businessId, status: "ACCEPTED", grandTotalPence: { not: null } },
      _sum: { grandTotalPence: true },
    }),
    db.quotation.findMany({
      where: { businessId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: QUOTE_INCLUDE,
    }),
    // Jobs complete (accepted + completion date passed) but never invoiced.
    db.quotation.findMany({
      where: {
        businessId,
        status: "ACCEPTED",
        completionDate: { lt: new Date() },
        invoices: { none: {} },
      },
      orderBy: { completionDate: "asc" },
      take: 20,
      select: {
        id: true,
        quoteNumber: true,
        title: true,
        grandTotalPence: true,
        completionDate: true,
        client: { select: { name: true, companyName: true } },
      },
    }),
  ]);

  const counts = Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) as Record<string, number>;
  return {
    counts: {
      DRAFT: counts.DRAFT ?? 0,
      SENT: counts.SENT ?? 0,
      ACCEPTED: counts.ACCEPTED ?? 0,
      REJECTED: counts.REJECTED ?? 0,
      EXPIRED: counts.EXPIRED ?? 0,
      ARCHIVED: counts.ARCHIVED ?? 0,
    },
    totalValuePence: toNum(totalValue._sum.grandTotalPence) ?? 0,
    acceptedValuePence: toNum(acceptedValue._sum.grandTotalPence) ?? 0,
    recent: recent.map(serializeQuote),
    invoicingDue: invoicingDue.map((q) => ({
      quoteId: q.id,
      quoteNumber: q.quoteNumber,
      title: q.title,
      clientName: q.client?.companyName || q.client?.name || null,
      grandTotalPence: toNum(q.grandTotalPence) ?? 0,
      completionDate: q.completionDate ? iso(q.completionDate) : null,
    })),
  };
}

/** Accepted quotations available to be turned into an invoice. */
export async function listAcceptedQuotations(ownerId: string) {
  const businessId = await tenantId(ownerId);
  const rows = await db.quotation.findMany({
    where: { businessId, status: "ACCEPTED" },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { client: true },
  });
  return rows.map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title,
    grandTotalPence: q.grandTotalPence !== null ? Number(q.grandTotalPence) : null,
    client: q.client ? q.client.companyName || q.client.name : null,
    updatedAt: q.updatedAt,
  }));
}

// ----------------------------------------------------------------------------
// GDPR — storage limitation
// ----------------------------------------------------------------------------

/** Pure eligibility check for the rejected-quote purge. Quotations that were
 *  invoiced are skipped — the invoice's own 6-year purge already detaches the
 *  source quotation's client PII, so they keep their data until then. */
export function rejectedQuotePastRetention(
  status: QuoteStatus,
  retainedUntil: Date | null,
  now: Date,
): boolean {
  if (status !== "REJECTED") return false;
  if (!retainedUntil) return false;
  return retainedUntil <= now;
}

/**
 * Storage-limitation sweep (UK GDPR Art. 5(1)(e), operator-run via
 * `npm run db:purge-retired`): rejected quotations past their 12-month
 * re-quote / dispute window keep their number, amounts and line items (pricing
 * analytics survive) but lose every piece of client PII. Quotations with
 * invoices are left to the invoice purge. Idempotent; returns the count.
 */
export async function purgeRetiredQuoteData(now: Date = new Date()) {
  const expired = await db.quotation.findMany({
    where: {
      status: "REJECTED",
      retainedUntil: { not: null, lte: now },
      invoices: { none: {} },
    },
    select: { id: true },
  });
  if (expired.length === 0) return { quotations: 0 };

  const retiredTitle = `[Retired quotation — ${now.toISOString().slice(0, 10)}]`;
  await db.quotation.updateMany({
    where: { id: { in: expired.map((e) => e.id) } },
    data: {
      clientId: null,
      title: retiredTitle,
      siteContact: null,
      siteAddressLine1: null,
      siteAddressLine2: null,
      siteCity: null,
      sitePostcode: null,
    },
  });
  return { quotations: expired.length };
}

// ----------------------------------------------------------------------------

export async function tenantId(ownerId: string): Promise<string> {
  const { businessId } = await resolveBusiness(ownerId);
  return businessId;
}