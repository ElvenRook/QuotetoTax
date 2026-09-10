import "server-only";

import type { LineItemCategory, Prisma, DiscountType, QuoteStatus } from "@prisma/client";
import { toNum } from "@/lib/utils";
import { toISODate } from "@/lib/format";
import { parseAttributes, parseSpecFields, type SpecAttribute, type SpecField } from "@/lib/spec";

// ----------------------------------------------------------------------------
// DTOs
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

  createdById: string;
  createdBy: { id: string; name: string; email: string } | null;
  updatedByUserId: string | null;
  updatedByUser: { id: string; name: string } | null;
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email: string } | null;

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

export type QuoteRow = Prisma.QuotationGetPayload<{ include: typeof QUOTE_INCLUDE }>;

// ----------------------------------------------------------------------------
// Prisma include constant
// ----------------------------------------------------------------------------

export const QUOTE_INCLUDE = {
  client: { select: { id: true, name: true, companyName: true, email: true, phone: true } },
  lineItems: { orderBy: { sortOrder: "asc" as const } },
  createdBy: { select: { id: true, name: true, email: true } },
  updatedByUser: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
};

// ----------------------------------------------------------------------------
// Serialization (Prisma BigInt -> plain numbers for the client)
// ----------------------------------------------------------------------------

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
    startDate: q.startDate ? toISODate(q.startDate) : null,
    completionDate: q.completionDate ? toISODate(q.completionDate) : null,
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
    validUntil: q.validUntil ? toISODate(q.validUntil) : null,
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
    createdById: q.createdById,
    createdBy: q.createdBy ?? null,
    updatedByUserId: q.updatedByUserId ?? null,
    updatedByUser: q.updatedByUser ?? null,
    assignedToId: q.assignedToId ?? null,
    assignedTo: q.assignedTo ?? null,
    client: q.client,
    lineItems: q.lineItems.map(serializeLineItem),
    earlyStartConsent: q.earlyStartConsent,
    earlyStartConsentAt: q.earlyStartConsentAt ? q.earlyStartConsentAt.toISOString() : null,
    earlyStartConsentIp: q.earlyStartConsentIp ?? null,
    depositPercentBp: q.depositPercentBp ?? null,
    paymentScheduleJson: q.paymentScheduleJson ?? null,
  };
}

export function serializeLineItem(li: Prisma.QuotationLineItemGetPayload<Record<string, never>>): LineItemDto {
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

// ----------------------------------------------------------------------------
// Patch / input shapes (validated upstream)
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
  assignedToId?: string | null;
}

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

export interface QuoteListOptions {
  q?: string;
  status?: QuoteStatus;
  createdById?: string;
  assignedToId?: string;
  /** Filter by team assignment. null = "All Teams" (no filter). */
  teamId?: string | null;
  page?: number;
  limit?: number;
  sort?: "updated" | "created" | "value";
}
