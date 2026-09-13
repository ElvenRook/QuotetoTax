/**
 * Pure invoice helpers: payment status computation, serialization, bill-to
 * snapshots, statutory-interest calculation, and shared types.
 *
 * This module has NO side effects and NO database access — safe to import
 * from tests, scripts, and the browser (via the DTO types only).
 */

import { mulBp } from "@/lib/money";
import { lineSubtotalPence } from "@/lib/calc/invoice";
export { lineSubtotalPence };
import { toNum } from "@/lib/utils";
import { toISODate } from "@/lib/format";
import { retainUntilFor as retentionDate } from "@/lib/retention";
import type { InvoiceStatus } from "@prisma/client";
import type { Prisma } from "@prisma/client";

// ----------------------------------------------------------------------------
// Payment status computation
// ----------------------------------------------------------------------------

/** Derive invoice status + paidAt from current payment totals. */
export function computePaymentStatus(
  grandTotalPence: number,
  totalPaidPence: number,
  paidAtDate?: Date | null,
  dueAt?: Date | null,
): { status: InvoiceStatus; paidAt: Date | null } {
  const grand = grandTotalPence;
  if (grand > 0 && totalPaidPence >= grand) {
    return { status: "PAID", paidAt: paidAtDate ?? new Date() };
  }
  if (totalPaidPence > 0) {
    // Preserve OVERDUE status when the invoice is still past due
    if (dueAt && dueAt < new Date()) {
      return { status: "OVERDUE", paidAt: null };
    }
    return { status: "PARTIAL", paidAt: null };
  }
  return { status: "SENT", paidAt: null };
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

/** Sum payment amounts, excluding BOUNCED payments (HMRC: bounced cheques do not count). */
export function sumPayments(payments: { amountPence: bigint | number; status?: string | null }[]): number {
  return payments
    .filter((p) => p.status !== "BOUNCED")
    .reduce((acc, p) => acc + Number(p.amountPence), 0);
}

const RETAIN_INVOICES_YEARS = 6; // HMRC: keep VAT records 6 years from issue

/** UK GDPR storage limitation: personal data on invoices is kept for the
 *  statutory HMRC period, running from the issue date (tax point) when known,
 *  else from creation (drafts). Export for tests. */
export function retainUntilFor(createdAt: Date, issuedAt: Date | null): Date {
  return retentionDate(issuedAt ?? createdAt, RETAIN_INVOICES_YEARS);
}

// ----------------------------------------------------------------------------
// Bill-to snapshot
// ----------------------------------------------------------------------------

/** Bill-to snapshot source — the client row (address may be absent). */
export interface BillToClientSource {
  name: string;
  companyName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  phone?: string | null;
  email?: string | null;
}

/** Site-address fallback — the source quotation's site address. */
export interface BillToSiteSource {
  siteAddressLine1?: string | null;
  siteAddressLine2?: string | null;
  siteCity?: string | null;
  sitePostcode?: string | null;
}

export type BillToSnapshot = {
  billToName: string | null;
  billToCompanyName: string | null;
  billToAddressLine1: string | null;
  billToAddressLine2: string | null;
  billToCity: string | null;
  billToCounty: string | null;
  billToPostcode: string | null;
  billToPhone: string | null;
  billToEmail: string | null;
};

/**
 * Build the bill-to snapshot for a new/reattached client. Client-record
 * values win; the source quotation's site address fills any missing address
 * fields so "Bill to" renders even when the client record has no address.
 */
export function billToSnapshot(client: BillToClientSource, site?: BillToSiteSource | null): BillToSnapshot {
  return {
    billToName: client.name,
    billToCompanyName: client.companyName ?? null,
    billToAddressLine1: client.addressLine1 ?? site?.siteAddressLine1 ?? null,
    billToAddressLine2: client.addressLine2 ?? site?.siteAddressLine2 ?? null,
    billToCity: client.city ?? site?.siteCity ?? null,
    billToCounty: client.county ?? null,
    billToPostcode: client.postcode ?? site?.sitePostcode ?? null,
    billToPhone: client.phone ?? null,
    billToEmail: client.email ?? null,
  };
}

/** All-null bill-to snapshot, used when the client is detached. */
export const clearBillToSnapshot: BillToSnapshot = {
  billToName: null,
  billToCompanyName: null,
  billToAddressLine1: null,
  billToAddressLine2: null,
  billToCity: null,
  billToCounty: null,
  billToPostcode: null,
  billToPhone: null,
  billToEmail: null,
};

// ----------------------------------------------------------------------------
// Statutory interest (Late Payment of Commercial Debts (Interest) Act 1998)
// ----------------------------------------------------------------------------

export interface StatutoryInterestResult {
  statutoryRateBp: number;
  daysLate: number;
  dailyInterestPence: number;
  interestPence: number;
  compensationPence: number;
}

const INTEREST_ON_TOP_BP = 800; // BoE base + 8%
const COMP_PENCE_LOW = 4000; //    < £1,000
const COMP_PENCE_MID = 7000; //    £1,000 – £9,999.99
const COMP_PENCE_HIGH = 10_000; // £10,000+

/**
 * Statutory interest & fixed compensation on an overdue B2B invoice, calculated
 * to the day. Interest is simple, running from the day after the payment due
 * date. Fixed compensation tiers follow the Act and are tied to the DEBT VALUE
 * (the invoice total), not the amount still outstanding, so partial payments do
 * not drop the tier.
 */
export function calculateStatutoryInterest(opts: {
  dueAt: Date;
  outstandingPence: number;
  debtValuePence?: number;
  baseRateBp: number;
  asOf: Date;
}): StatutoryInterestResult {
  const daysLate = Math.max(0, Math.floor((opts.asOf.getTime() - opts.dueAt.getTime()) / 86_400_000));
  if (daysLate === 0 || opts.outstandingPence <= 0) {
    return { statutoryRateBp: opts.baseRateBp + INTEREST_ON_TOP_BP, daysLate, dailyInterestPence: 0, interestPence: 0, compensationPence: 0 };
  }

  const statutoryRateBp = opts.baseRateBp + INTEREST_ON_TOP_BP;
  const annualPence = mulBp(opts.outstandingPence, statutoryRateBp);
  const dailyInterestPence = Math.round(annualPence / 365);
  const interestPence = Math.round((annualPence * daysLate) / 365);

  const debtValuePence = opts.debtValuePence ?? opts.outstandingPence;
  const compensationPence =
    debtValuePence < 100_000 ? COMP_PENCE_LOW : debtValuePence < 1_000_000 ? COMP_PENCE_MID : COMP_PENCE_HIGH;

  return { statutoryRateBp, daysLate, dailyInterestPence, interestPence, compensationPence };
}

// ----------------------------------------------------------------------------
// Line item input
// ----------------------------------------------------------------------------

export interface InvoiceLineItemInput {
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  isManual?: boolean;
  isAiSuggested?: boolean;
  isConfirmed?: boolean;
}

// ----------------------------------------------------------------------------
// Serialization (Prisma BigInt -> plain numbers for the client)
// ----------------------------------------------------------------------------

export interface InvoiceLineItemDto {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  sortOrder: number;
  isManual: boolean;
  isAiSuggested: boolean;
  isConfirmed: boolean;
  subtotalPence: number;
}

export interface InvoicePaymentDto {
  id: string;
  amountPence: number;
  paymentRef: string | null;
  method: string | null;
  reference: string | null;
  notes: string | null;
  receivedAt: string;
  // Cheque / card lifecycle (HMRC-compliant)
  status: string | null;      // null = CLEARED, "PENDING", "CLEARED", "BOUNCED"
  chequeNumber: string | null;
  chequeDate: string | null;  // ISO date or null
  clearedAt: string | null;
  bouncedAt: string | null;
  bounceReason: string | null;
}

export interface InvoiceDto {
  id: string;
  businessId: string;
  clientId: string | null;
  sourceQuotationId: string | null;
  type: "INVOICE" | "CREDIT_NOTE";
  creditNoteOfId: string | null;
  creditNoteOfNumber: string | null;
  creditNoteReason: string | null;
  invoiceNumber: string;
  status: InvoiceStatus;
  title: string;
  description: string;
  currency: string;
  clientIsBusiness: boolean;
  isVatRegistered: boolean;
  vatNumber: string | null;
  billToName: string | null;
  billToCompanyName: string | null;
  billToAddressLine1: string | null;
  billToAddressLine2: string | null;
  billToCity: string | null;
  billToCounty: string | null;
  billToPostcode: string | null;
  billToPhone: string | null;
  billToEmail: string | null;
  vatRateBp: number;
  isCisReverseCharge: boolean;
  cisDeductionRate: number;
  cisVatWouldHaveBeenPence: number | null;
  statutoryInterestBaseRateBp: number;
  paymentTerms: string;
  paymentDueDays: number;
  issuedAt: string | null;
  dueAt: string | null;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  netSubtotalPence: number;
  vatAmountPence: number;
  grandTotalPence: number;
  isComputed: boolean;
  aiWarningsJson: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
  createdById: string;
  createdBy: { id: string; name: string; email: string } | null;
  updatedByUserId: string | null;
  updatedByUser: { id: string; name: string } | null;
  assignedToId: string | null;
  assignedTo: { id: string; name: string; email: string } | null;
  paidPence: number;
  outstandingPence: number;
  client:
    | {
        id: string;
        name: string;
        companyName: string | null;
        email: string | null;
        phone: string | null;
        addressLine1: string | null;
        addressLine2: string | null;
        city: string | null;
        county: string | null;
        postcode: string | null;
      }
    | null;
  sourceQuotation: { id: string; quoteNumber: string; title: string } | null;
  creditNotes: { id: string; invoiceNumber: string; grandTotalPence: number; status: string; issuedAt: string | null }[];
  lineItems: InvoiceLineItemDto[];
  payments: InvoicePaymentDto[];
}

export const INVOICE_INCLUDE = {
  client: {
    select: {
      id: true,
      name: true,
      companyName: true,
      email: true,
      phone: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
    },
  },
  sourceQuotation: { select: { id: true, quoteNumber: true, title: true } },
  creditNoteOf: { select: { id: true, invoiceNumber: true } },
  creditNotes: { select: { id: true, invoiceNumber: true, grandTotalPence: true, status: true, issuedAt: true }, where: { status: { not: "VOID" } } },
  lineItems: { orderBy: { sortOrder: "asc" as const } },
  payments: { orderBy: { receivedAt: "asc" as const } },
  createdBy: { select: { id: true, name: true, email: true } },
  updatedByUser: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
} as const;

export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

export function serializeInvoice(inv: InvoiceRow): InvoiceDto {
  const paid = sumPayments(inv.payments);
  const grand = toNum(inv.grandTotalPence) ?? 0;
  return {
    id: inv.id,
    businessId: inv.businessId,
    clientId: inv.clientId,
    sourceQuotationId: inv.sourceQuotationId,
    type: inv.type,
    creditNoteOfId: inv.creditNoteOfId,
    creditNoteOfNumber: inv.creditNoteOf?.invoiceNumber ?? null,
    creditNoteReason: inv.creditNoteReason,
    invoiceNumber: inv.invoiceNumber,
    status: inv.status,
    title: inv.title,
    description: inv.description,
    currency: inv.currency,
    clientIsBusiness: inv.clientIsBusiness,
    isVatRegistered: inv.isVatRegistered,
    vatNumber: inv.vatNumber,
    billToName: inv.billToName,
    billToCompanyName: inv.billToCompanyName,
    billToAddressLine1: inv.billToAddressLine1,
    billToAddressLine2: inv.billToAddressLine2,
    billToCity: inv.billToCity,
    billToCounty: inv.billToCounty,
    billToPostcode: inv.billToPostcode,
    billToPhone: inv.billToPhone,
    billToEmail: inv.billToEmail,
    vatRateBp: inv.vatRateBp,
    isCisReverseCharge: inv.isCisReverseCharge,
    cisDeductionRate: inv.cisDeductionRate,
    cisVatWouldHaveBeenPence: toNum(inv.cisVatWouldHaveBeenPence),
    statutoryInterestBaseRateBp: inv.statutoryInterestBaseRateBp,
    paymentTerms: inv.paymentTerms,
    paymentDueDays: inv.paymentDueDays,
    issuedAt: inv.issuedAt ? toISODate(inv.issuedAt) : null,
    dueAt: inv.dueAt ? toISODate(inv.dueAt) : null,
    sentAt: inv.sentAt ? inv.sentAt.toISOString() : null,
    paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
    voidedAt: inv.voidedAt ? inv.voidedAt.toISOString() : null,
    voidReason: inv.voidReason,
    netSubtotalPence: toNum(inv.netSubtotalPence) ?? 0,
    vatAmountPence: toNum(inv.vatAmountPence) ?? 0,
    grandTotalPence: grand,
    isComputed: inv.isComputed,
    aiWarningsJson: inv.aiWarningsJson,
    revision: inv.revision,
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
    createdById: inv.createdById,
    createdBy: inv.createdBy ?? null,
    updatedByUserId: inv.updatedByUserId ?? null,
    updatedByUser: inv.updatedByUser ?? null,
    assignedToId: inv.assignedToId ?? null,
    assignedTo: inv.assignedTo ?? null,
    paidPence: paid,
    outstandingPence: Math.max(grand - paid, 0),
    client: inv.client,
    sourceQuotation: inv.sourceQuotation,
    creditNotes: (inv.creditNotes ?? []).map((cn) => ({
      id: cn.id,
      invoiceNumber: cn.invoiceNumber,
      grandTotalPence: toNum(cn.grandTotalPence) ?? 0,
      status: cn.status,
      issuedAt: cn.issuedAt ? cn.issuedAt.toISOString() : null,
    })),
    lineItems: inv.lineItems.map(serializeLineItem),
    payments: inv.payments.map(serializePayment),
  };
}

function serializeLineItem(li: Prisma.InvoiceLineItemGetPayload<Record<string, never>>): InvoiceLineItemDto {
  return {
    id: li.id,
    description: li.description,
    quantity: li.quantity,
    unit: li.unit,
    unitCostPence: toNum(li.unitCostPence),
    labourHours: li.labourHours,
    labourRatePencePerHour: toNum(li.labourRatePencePerHour),
    vatRateBp: li.vatRateBp,
    sortOrder: li.sortOrder,
    isManual: li.isManual,
    isAiSuggested: li.isAiSuggested,
    isConfirmed: li.isConfirmed,
    subtotalPence: toNum(li.subtotalPence) ?? 0,
  };
}

function serializePayment(p: Prisma.InvoicePaymentGetPayload<Record<string, never>>): InvoicePaymentDto {
  return {
    id: p.id,
    amountPence: Number(p.amountPence),
    paymentRef: p.paymentRef,
    method: p.method,
    reference: p.reference,
    notes: p.notes,
    receivedAt: p.receivedAt.toISOString(),
    status: p.status,
    chequeNumber: p.chequeNumber,
    chequeDate: p.chequeDate?.toISOString() ?? null,
    clearedAt: p.clearedAt?.toISOString() ?? null,
    bouncedAt: p.bouncedAt?.toISOString() ?? null,
    bounceReason: p.bounceReason,
  };
}
