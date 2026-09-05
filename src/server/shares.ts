import { randomBytes } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";
import { tenantId } from "@/server/quotations";
import { writeAudit } from "@/server/audit";
import { log } from "@/lib/log";
import { sendQuoteAcceptedNotification, sendQuoteDeclinedNotification, sendSignedQuoteEmail } from "@/server/email";
import { renderSignedQuotePdf } from "@/server/pdf";
import { saveAttachmentFile } from "@/server/storage";
import type { ShareDocumentType } from "@prisma/client";

/** How long a share link stays live before it 404s (client re-quote/dispute
 *  window; the sender just generates a fresh link if needed). */
export const SHARE_LINK_TTL_DAYS = 30;

function newToken(): string {
  return randomBytes(24).toString("base64url"); // 192 bits — unguessable
}

export interface CreateShareLinkInput {
  quotationId?: string | null;
  invoiceId?: string | null;
  creditNoteId?: string | null;
}

/** Create a share link for one document (tenant-scoped). The returned URL is
 *  the capability — it renders a read-only client view + PDF download. */
export async function createShareLink(ownerId: string, opts: CreateShareLinkInput) {
  const businessId = await tenantId(ownerId);
  const quotationId = opts.quotationId ?? null;
  const invoiceId = opts.invoiceId ?? null;
  const creditNoteId = opts.creditNoteId ?? null;
  const count = [quotationId, invoiceId, creditNoteId].filter(Boolean).length;
  if (count !== 1) {
    throw new ApiError("Provide exactly one of quotationId, invoiceId, or creditNoteId", 400);
  }
  let documentType: ShareDocumentType;
  let resolvedId: string;
  if (quotationId) {
    documentType = "QUOTATION";
    resolvedId = quotationId;
  } else if (creditNoteId) {
    documentType = "CREDIT_NOTE";
    resolvedId = creditNoteId;
  } else {
    documentType = "INVOICE";
    resolvedId = invoiceId!;
  }

  // Validate the document exists and check AI review status
  if (documentType === "QUOTATION") {
    const quote = await db.quotation.findFirst({
      where: { id: resolvedId, businessId },
      select: { id: true, aiWarningsJson: true },
    });
    if (!quote) throw new ApiError("Document not found", 404);
    if (quote.aiWarningsJson) {
      throw new ApiError(
        "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
        409,
      );
    }
  } else {
    // INVOICE or CREDIT_NOTE — both stored in Invoice table
    const doc = await db.invoice.findFirst({
      where: { id: resolvedId, businessId },
      select: { id: true, aiWarningsJson: true },
    });
    if (!doc) throw new ApiError("Document not found", 404);
    if (doc.aiWarningsJson) {
      throw new ApiError(
        "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
        409,
      );
    }
  }

  const token = newToken();
  const expiresAt = new Date(Date.now() + SHARE_LINK_TTL_DAYS * 86_400_000);
  const created = await db.shareLink.create({
    data: {
      businessId,
      documentType,
      quotationId: documentType === "QUOTATION" ? resolvedId : null,
      invoiceId: documentType === "INVOICE" ? resolvedId : documentType === "CREDIT_NOTE" ? resolvedId : null,
      token,
      expiresAt,
    },
  });

  return { token: created.token, expiresAt: created.expiresAt, url: `${env.appUrl}/s/${created.token}` };
}

/** Resolve a token to its live link — 404s for unknown, revoked or expired
 *  links, stamps lastAccessedAt (fire-and-forget) and returns the row. */
export async function getShareLink(token: string) {
  const link = await db.shareLink.findUnique({ where: { token } });
  if (!link || link.revokedAt || link.expiresAt < new Date()) {
    throw new ApiError("This link has expired or is no longer valid.", 404);
  }
  void db.shareLink.update({ where: { id: link.id }, data: { lastAccessedAt: new Date() } }).catch(() => {});
  return link;
}

function toNum(v: bigint | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

export interface ShareViewDto {
  documentType: ShareDocumentType;
  number: string;
  title: string;
  status: string;
  currency: string;
  issuedAt: string | null;
  validUntil: string | null;
  dueAt: string | null;
  paymentTerms: string | null;
  netSubtotalPence: number | null;
  vatAmountPence: number | null;
  grandTotalPence: number | null;
  outstandingPence: number | null;
  business: {
    name: string;
    phone: string | null;
    email: string | null;
    logoDataUri: string | null;
    contactName: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    postcode: string | null;
    website: string | null;
    businessHours: string | null;
    registrationNo: string | null;
    vatNumber: string | null;
  };
  client: {
    name: string;
    companyName: string | null;
    addressLine1: string | null;
    city: string | null;
    postcode: string | null;
  } | null;
  lineItems: Array<{ description: string; quantity: number; unit: string; totalPence: number | null }>;
  bankAccountName: string | null;
  bankSortCode: string | null;
  bankAccountNumber: string | null;
  bankName: string | null;
  // Customer acceptance status (quotations only)
  customerAcceptedAt: string | null;
  customerDeclinedAt: string | null;
  customerDeclineReason: string | null;
  acceptedByName: string | null;
  // Terms & conditions + cancellation notice
  termsAndConditions: string | null;
  showCancellationNotice: boolean;
  businessEmail: string | null;
  businessAddress: string | null;
  // Early start consent (quotations only)
  earlyStartConsent: boolean;
  earlyStartConsentDate: string | null;
  earlyStartConsentIp: string | null;
  // Deposit & payment schedule
  depositPercentBp: number | null;
  paymentScheduleJson: string | null;
  settings: {
    defaultDepositPercentBp: number | null;
    requireDeposit: boolean;
  };
  // Job details (quotations only)
  description: string | null;
  scopeOfWork: string | null;
  siteAddressLine1: string | null;
  siteCity: string | null;
  sitePostcode: string | null;
  startDate: string | null;
  completionDate: string | null;
  // Specification
  tradeType: string | null;
  specFieldsJson: string | null;
  // Detailed sections
  methodStatement: string | null;
  riskAssessmentJson: string | null;
  scheduleJson: string | null;
  assumptionsJson: string | null;
  exclusionsJson: string | null;
  // Settings-driven fields
  variationClause: string | null;
  dayRatePence: number | null;
  calloutRatePence: number | null;
  priceFixPeriodDays: number | null;
  priceFluctuationThresholdBp: number | null;
  // Discount & revision
  discountPence: number | null;
  discountType: string | null;
  revision: number;
  // Credit note specific
  creditNoteOfNumber: string | null;
  creditNoteReason: string | null;
}

/** Read-only view of a shared document for the public /s/[token] page. */
export async function getShare(token: string): Promise<ShareViewDto> {
  const link = await getShareLink(token);

  if (link.documentType === "QUOTATION") {
    const quote = await db.quotation.findFirst({
      where: { id: link.quotationId ?? "", businessId: link.businessId },
      select: {
        quoteNumber: true,
        title: true,
        status: true,
        currency: true,
        issuedAt: true,
        validUntil: true,
        paymentTerms: true,
        netSubtotalPence: true,
        vatAmountPence: true,
        grandTotalPence: true,
        customerAcceptedAt: true,
        customerDeclinedAt: true,
        customerDeclineReason: true,
        earlyStartConsent: true,
        earlyStartConsentAt: true,
        earlyStartConsentIp: true,
        depositPercentBp: true,
        paymentScheduleJson: true,
        description: true,
        scopeOfWork: true,
        siteAddressLine1: true,
        siteCity: true,
        sitePostcode: true,
        startDate: true,
        completionDate: true,
        tradeType: true,
        specJson: true,
        methodStatement: true,
        riskAssessmentJson: true,
        scheduleJson: true,
        assumptionsJson: true,
        exclusionsJson: true,
        discountPence: true,
        discountType: true,
        revision: true,
        business: {
          select: {
            name: true,
            phone: true,
            email: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            county: true,
            postcode: true,
            contactName: true,
            website: true,
            registrationNo: true,
            vatNumber: true,
            logoData: true,
            logoMimeType: true,
            settings: {
              select: {
                bankAccountName: true,
                bankSortCode: true,
                bankAccountNumber: true,
                bankName: true,
                defaultTermsAndConditions: true,
                includeCancellationNotice: true,
                defaultDepositPercentBp: true,
                requireDeposit: true,
                defaultVariationClause: true,
                defaultDayRatePence: true,
                defaultCalloutRatePence: true,
                priceFixPeriodDays: true,
                priceFluctuationThresholdBp: true,
                businessHours: true,
              },
            },
          },
        },
        client: {
          select: {
            name: true,
            companyName: true,
            addressLine1: true,
            city: true,
            postcode: true,
          },
        },
        lineItems: {
          orderBy: { sortOrder: "asc" },
          select: { description: true, quantity: true, unit: true, totalPence: true },
        },
        shareLinks: {
          where: { acceptedAt: { not: null } },
          orderBy: { acceptedAt: "desc" },
          take: 1,
          select: { acceptedByName: true, acceptedAt: true },
        },
      },
    });
    if (!quote) throw new ApiError("Document not found", 404);
    const settings = quote.business.settings;
    const latestAcceptance = quote.shareLinks[0] ?? null;
    const businessAddress = [
      quote.business.addressLine1,
      quote.business.addressLine2,
      quote.business.city,
      quote.business.county,
      quote.business.postcode,
    ].filter(Boolean).join(", ") || null;
    const logoDataUri = quote.business.logoData
      ? `data:${quote.business.logoMimeType ?? "image/png"};base64,${Buffer.from(quote.business.logoData).toString("base64")}`
      : null;
    return {
      documentType: "QUOTATION",
      number: quote.quoteNumber,
      title: quote.title,
      status: quote.status,
      currency: quote.currency,
      issuedAt: quote.issuedAt ? quote.issuedAt.toISOString() : null,
      validUntil: quote.validUntil ? quote.validUntil.toISOString() : null,
      dueAt: null,
      paymentTerms: quote.paymentTerms,
      netSubtotalPence: toNum(quote.netSubtotalPence),
      vatAmountPence: toNum(quote.vatAmountPence),
      grandTotalPence: toNum(quote.grandTotalPence),
      outstandingPence: null,
      business: {
        name: quote.business.name,
        phone: quote.business.phone,
        email: quote.business.email,
        logoDataUri,
        contactName: quote.business.contactName ?? null,
        addressLine1: quote.business.addressLine1 ?? null,
        addressLine2: quote.business.addressLine2 ?? null,
        city: quote.business.city ?? null,
        postcode: quote.business.postcode ?? null,
        website: quote.business.website ?? null,
        businessHours: settings?.businessHours ?? null,
        registrationNo: quote.business.registrationNo ?? null,
        vatNumber: quote.business.vatNumber ?? null,
      },
      client: quote.client
        ? {
            name: quote.client.name,
            companyName: quote.client.companyName ?? null,
            addressLine1: quote.client.addressLine1 ?? null,
            city: quote.client.city ?? null,
            postcode: quote.client.postcode ?? null,
          }
        : null,
      lineItems: quote.lineItems.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        totalPence: toNum(l.totalPence),
      })),
      bankAccountName: settings?.bankAccountName ?? null,
      bankSortCode: settings?.bankSortCode ?? null,
      bankAccountNumber: settings?.bankAccountNumber ?? null,
      bankName: settings?.bankName ?? null,
      customerAcceptedAt: quote.customerAcceptedAt ? quote.customerAcceptedAt.toISOString() : null,
      customerDeclinedAt: quote.customerDeclinedAt ? quote.customerDeclinedAt.toISOString() : null,
      customerDeclineReason: quote.customerDeclineReason ?? null,
      acceptedByName: latestAcceptance?.acceptedByName ?? null,
      termsAndConditions: settings?.defaultTermsAndConditions ?? null,
      showCancellationNotice: settings?.includeCancellationNotice ?? true,
      businessEmail: quote.business.email ?? null,
      businessAddress,
      earlyStartConsent: quote.earlyStartConsent,
      earlyStartConsentDate: quote.earlyStartConsentAt ? quote.earlyStartConsentAt.toISOString() : null,
      earlyStartConsentIp: quote.earlyStartConsentIp ?? null,
      depositPercentBp: quote.depositPercentBp ?? null,
      paymentScheduleJson: quote.paymentScheduleJson ?? null,
      settings: {
        defaultDepositPercentBp: settings?.defaultDepositPercentBp ?? null,
        requireDeposit: settings?.requireDeposit ?? false,
      },
      description: quote.description ?? null,
      scopeOfWork: quote.scopeOfWork ?? null,
      siteAddressLine1: quote.siteAddressLine1 ?? null,
      siteCity: quote.siteCity ?? null,
      sitePostcode: quote.sitePostcode ?? null,
      startDate: quote.startDate ? quote.startDate.toISOString() : null,
      completionDate: quote.completionDate ? quote.completionDate.toISOString() : null,
      tradeType: quote.tradeType ?? null,
      specFieldsJson: quote.specJson ?? null,
      methodStatement: quote.methodStatement ?? null,
      riskAssessmentJson: quote.riskAssessmentJson ?? null,
      scheduleJson: quote.scheduleJson ?? null,
      assumptionsJson: quote.assumptionsJson ?? null,
      exclusionsJson: quote.exclusionsJson ?? null,
      variationClause: settings?.defaultVariationClause ?? null,
      dayRatePence: toNum(settings?.defaultDayRatePence),
      calloutRatePence: toNum(settings?.defaultCalloutRatePence),
      priceFixPeriodDays: settings?.priceFixPeriodDays ?? null,
      priceFluctuationThresholdBp: settings?.priceFluctuationThresholdBp ?? null,
      discountPence: toNum(quote.discountPence),
      discountType: quote.discountType ?? null,
      revision: quote.revision,
      creditNoteOfNumber: null,
      creditNoteReason: null,
    };
  }

  // CREDIT_NOTE branch
  if (link.documentType === "CREDIT_NOTE") {
    const cn = await db.invoice.findFirst({
      where: { id: link.invoiceId ?? "", businessId: link.businessId },
      select: {
        invoiceNumber: true,
        title: true,
        status: true,
        currency: true,
        issuedAt: true,
        creditNoteReason: true,
        netSubtotalPence: true,
        vatAmountPence: true,
        grandTotalPence: true,
        description: true,
        revision: true,
        creditNoteOf: { select: { invoiceNumber: true, issuedAt: true } },
        business: {
          select: {
            name: true,
            phone: true,
            email: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            county: true,
            postcode: true,
            contactName: true,
            website: true,
            registrationNo: true,
            vatNumber: true,
            logoData: true,
            logoMimeType: true,
            settings: {
              select: {
                bankAccountName: true,
                bankSortCode: true,
                bankAccountNumber: true,
                bankName: true,
                defaultTermsAndConditions: true,
                businessHours: true,
              },
            },
          },
        },
        client: {
          select: {
            name: true,
            companyName: true,
            addressLine1: true,
            city: true,
            postcode: true,
          },
        },
        lineItems: {
          orderBy: { sortOrder: "asc" },
          select: { description: true, quantity: true, unit: true, subtotalPence: true },
        },
      },
    });
    if (!cn) throw new ApiError("Credit note not found", 404);
    const settings = cn.business.settings;
    const logoDataUri = cn.business.logoData
      ? `data:${cn.business.logoMimeType ?? "image/png"};base64,${Buffer.from(cn.business.logoData).toString("base64")}`
      : null;
    return {
      documentType: "CREDIT_NOTE" as ShareDocumentType,
      number: cn.invoiceNumber,
      title: cn.title,
      status: cn.status,
      currency: cn.currency,
      issuedAt: cn.issuedAt ? cn.issuedAt.toISOString() : null,
      validUntil: null,
      dueAt: null,
      paymentTerms: null,
      netSubtotalPence: toNum(cn.netSubtotalPence),
      vatAmountPence: toNum(cn.vatAmountPence),
      grandTotalPence: toNum(cn.grandTotalPence),
      outstandingPence: null,
      business: {
        name: cn.business.name,
        phone: cn.business.phone,
        email: cn.business.email,
        logoDataUri,
        contactName: cn.business.contactName ?? null,
        addressLine1: cn.business.addressLine1 ?? null,
        addressLine2: cn.business.addressLine2 ?? null,
        city: cn.business.city ?? null,
        postcode: cn.business.postcode ?? null,
        website: cn.business.website ?? null,
        businessHours: settings?.businessHours ?? null,
        registrationNo: cn.business.registrationNo ?? null,
        vatNumber: cn.business.vatNumber ?? null,
      },
      client: cn.client
        ? {
            name: cn.client.name,
            companyName: cn.client.companyName ?? null,
            addressLine1: cn.client.addressLine1 ?? null,
            city: cn.client.city ?? null,
            postcode: cn.client.postcode ?? null,
          }
        : null,
      lineItems: cn.lineItems.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        totalPence: toNum(l.subtotalPence),
      })),
      bankAccountName: settings?.bankAccountName ?? null,
      bankSortCode: settings?.bankSortCode ?? null,
      bankAccountNumber: settings?.bankAccountNumber ?? null,
      bankName: settings?.bankName ?? null,
      customerAcceptedAt: null,
      customerDeclinedAt: null,
      customerDeclineReason: null,
      acceptedByName: null,
      termsAndConditions: settings?.defaultTermsAndConditions ?? null,
      showCancellationNotice: false,
      businessEmail: cn.business.email ?? null,
      businessAddress: null,
      earlyStartConsent: false,
      earlyStartConsentDate: null,
      earlyStartConsentIp: null,
      depositPercentBp: null,
      paymentScheduleJson: null,
      settings: {
        defaultDepositPercentBp: null,
        requireDeposit: false,
      },
      description: cn.description ?? null,
      scopeOfWork: null,
      siteAddressLine1: null,
      siteCity: null,
      sitePostcode: null,
      startDate: null,
      completionDate: null,
      tradeType: null,
      specFieldsJson: null,
      methodStatement: null,
      riskAssessmentJson: null,
      scheduleJson: null,
      assumptionsJson: null,
      exclusionsJson: null,
      variationClause: null,
      dayRatePence: null,
      calloutRatePence: null,
      priceFixPeriodDays: null,
      priceFluctuationThresholdBp: null,
      discountPence: null,
      discountType: null,
      revision: cn.revision,
      creditNoteOfNumber: cn.creditNoteOf?.invoiceNumber ?? null,
      creditNoteReason: cn.creditNoteReason ?? null,
    };
  }

  const invoice = await db.invoice.findFirst({
    where: { id: link.invoiceId ?? "", businessId: link.businessId },
    select: {
      invoiceNumber: true,
      title: true,
      status: true,
      currency: true,
      issuedAt: true,
      dueAt: true,
      paymentTerms: true,
      netSubtotalPence: true,
      vatAmountPence: true,
      grandTotalPence: true,
      description: true,
      revision: true,
      payments: { select: { amountPence: true } },
      business: {
        select: {
          name: true,
          phone: true,
          email: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          county: true,
          postcode: true,
          contactName: true,
          website: true,
            registrationNo: true,
            vatNumber: true,
            logoData: true,
            logoMimeType: true,
            settings: {
              select: {
                bankAccountName: true,
                bankSortCode: true,
                bankAccountNumber: true,
                bankName: true,
                defaultTermsAndConditions: true,
                businessHours: true,
              },
            },
        },
      },
      client: {
        select: {
          name: true,
          companyName: true,
          addressLine1: true,
          city: true,
          postcode: true,
        },
      },
      lineItems: {
        orderBy: { sortOrder: "asc" },
        select: { description: true, quantity: true, unit: true, subtotalPence: true },
      },
    },
  });
  if (!invoice) throw new ApiError("Document not found", 404);

  const paid = invoice.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
  const grand = toNum(invoice.grandTotalPence) ?? 0;
  const settings = invoice.business.settings;
  const logoDataUri = invoice.business.logoData
    ? `data:${invoice.business.logoMimeType ?? "image/png"};base64,${Buffer.from(invoice.business.logoData).toString("base64")}`
    : null;
  return {
    documentType: "INVOICE",
    number: invoice.invoiceNumber,
    title: invoice.title,
    status: invoice.status,
    currency: invoice.currency,
    issuedAt: invoice.issuedAt ? invoice.issuedAt.toISOString() : null,
    validUntil: null,
    dueAt: invoice.dueAt ? invoice.dueAt.toISOString() : null,
    paymentTerms: invoice.paymentTerms,
    netSubtotalPence: toNum(invoice.netSubtotalPence),
    vatAmountPence: toNum(invoice.vatAmountPence),
    grandTotalPence: grand,
    outstandingPence: Math.max(0, grand - paid),
    business: {
      name: invoice.business.name,
      phone: invoice.business.phone,
      email: invoice.business.email,
      logoDataUri,
      contactName: invoice.business.contactName ?? null,
      addressLine1: invoice.business.addressLine1 ?? null,
      addressLine2: invoice.business.addressLine2 ?? null,
      city: invoice.business.city ?? null,
      postcode: invoice.business.postcode ?? null,
      website: invoice.business.website ?? null,
      businessHours: settings?.businessHours ?? null,
      registrationNo: invoice.business.registrationNo ?? null,
      vatNumber: invoice.business.vatNumber ?? null,
    },
    client: invoice.client
      ? {
          name: invoice.client.name,
          companyName: invoice.client.companyName ?? null,
          addressLine1: invoice.client.addressLine1 ?? null,
          city: invoice.client.city ?? null,
          postcode: invoice.client.postcode ?? null,
        }
      : null,
    lineItems: invoice.lineItems.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      totalPence: toNum(l.subtotalPence),
    })),
    bankAccountName: settings?.bankAccountName ?? null,
    bankSortCode: settings?.bankSortCode ?? null,
    bankAccountNumber: settings?.bankAccountNumber ?? null,
    bankName: settings?.bankName ?? null,
    customerAcceptedAt: null,
    customerDeclinedAt: null,
    customerDeclineReason: null,
    acceptedByName: null,
    termsAndConditions: settings?.defaultTermsAndConditions ?? null,
    showCancellationNotice: false,
    businessEmail: invoice.business.email ?? null,
    businessAddress: null,
    earlyStartConsent: false,
    earlyStartConsentDate: null,
    earlyStartConsentIp: null,
    depositPercentBp: null,
    paymentScheduleJson: null,
    settings: {
      defaultDepositPercentBp: null,
      requireDeposit: false,
    },
    description: invoice.description ?? null,
    scopeOfWork: null,
    siteAddressLine1: null,
    siteCity: null,
    sitePostcode: null,
    startDate: null,
    completionDate: null,
    tradeType: null,
    specFieldsJson: null,
    methodStatement: null,
    riskAssessmentJson: null,
    scheduleJson: null,
    assumptionsJson: null,
    exclusionsJson: null,
    variationClause: null,
    dayRatePence: null,
    calloutRatePence: null,
    priceFixPeriodDays: null,
    priceFluctuationThresholdBp: null,
    discountPence: null,
    discountType: null,
    revision: invoice.revision,
    creditNoteOfNumber: null,
    creditNoteReason: null,
  };
}

// ---------------------------------------------------------------------------
// Quote acceptance workflow
// ---------------------------------------------------------------------------

export interface AcceptQuoteInput {
  name: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Accept a quotation via its share link. Records the typed name as an
 *  e-signature with audit trail (IP, browser, timestamp). Updates the
 *  quotation status to ACCEPTED. */
export async function acceptQuote(token: string, input: AcceptQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      title: true,
      businessId: true,
      client: { select: { name: true, companyName: true, email: true } },
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Cannot accept a quotation with status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name.trim();
  if (!name) {
    throw new ApiError("Name is required to accept.", 400);
  }

  // Update share link with acceptance details
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      acceptedAt: now,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
    },
  });

  // Update quotation status and acceptance fields
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "ACCEPTED",
      customerAcceptedAt: now,
      acceptanceToken: token,
    },
  });

  await writeAudit({
    action: "quote.accepted_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      shareLinkId: link.id,
    },
    ip: input.ipAddress ?? null,
  });

  // Notify business owner (best-effort, non-blocking)
  void sendQuoteAcceptedNotification(quote.businessId, quote.quoteNumber, name).catch(() => {});

  log("info", "shares.quote_accepted", {
    quoteNumber: quote.quoteNumber,
    acceptedByName: name,
    token: token.slice(0, 8) + "...",
  });

  return {
    acceptedAt: now,
    acceptedByName: name,
    quoteNumber: quote.quoteNumber,
    status: "ACCEPTED" as const,
  };
}

// ---------------------------------------------------------------------------
// Quote digital signing workflow
// ---------------------------------------------------------------------------

export interface SignQuoteInput {
  name: string;
  signatureDataUrl: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  earlyStartConsent?: boolean;
}

/** Sign a quotation via its share link. Embeds the drawn signature into the
 *  PDF, saves the signed PDF to storage, records the acceptance with audit
 *  trail (IP, browser, timestamp), updates the quotation status to ACCEPTED,
 *  and emails the signed PDF to the business owner. */
export async function signQuote(token: string, input: SignQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      title: true,
      businessId: true,
      client: { select: { name: true, companyName: true, email: true } },
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Cannot accept a quotation with status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name.trim();
  if (!name) {
    throw new ApiError("Name is required to sign.", 400);
  }
  if (!input.signatureDataUrl) {
    throw new ApiError("Signature is required.", 400);
  }

  // Look up the business owner for PDF rendering
  const business = await db.business.findFirst({
    where: { id: quote.businessId },
    select: { ownerId: true },
  });
  if (!business) throw new ApiError("Business not found", 404);

  // Render the signed PDF with the embedded signature
  const signedPdfBuffer = await renderSignedQuotePdf(
    business.ownerId,
    quote.id,
    input.signatureDataUrl,
    name,
    input.ipAddress ?? null,
  );

  // Save the signed PDF to storage
  const signedPdfFilename = `${quote.quoteNumber}_signed.pdf`;
  const signedPdfPath = await saveAttachmentFile(
    quote.businessId,
    quote.id,
    signedPdfFilename,
    signedPdfBuffer,
  );

  // Update share link with acceptance + signed PDF details
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      acceptedAt: now,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
      signedPdfPath,
    },
  });

  // Update quotation status and acceptance fields
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "ACCEPTED",
      customerAcceptedAt: now,
      acceptanceToken: token,
      earlyStartConsent: input.earlyStartConsent ?? false,
      earlyStartConsentIp: input.earlyStartConsent ? (input.ipAddress ?? null) : null,
      earlyStartConsentAt: input.earlyStartConsent ? now : null,
    },
  });

  await writeAudit({
    action: "quote.signed_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      shareLinkId: link.id,
      signedPdfPath,
    },
    ip: input.ipAddress ?? null,
  });

  // Email the signed PDF to the business owner (best-effort, non-blocking)
  void sendSignedQuoteEmail(
    quote.businessId,
    quote.quoteNumber,
    name,
    signedPdfBuffer,
  ).catch(() => {});

  log("info", "shares.quote_signed", {
    quoteNumber: quote.quoteNumber,
    acceptedByName: name,
    token: token.slice(0, 8) + "...",
  });

  return {
    acceptedAt: now,
    acceptedByName: name,
    quoteNumber: quote.quoteNumber,
    status: "ACCEPTED" as const,
    signedPdfPath,
  };
}

export interface DeclineQuoteInput {
  name?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Decline a quotation via its share link. Records optional name and reason. */
export async function declineQuote(token: string, input: DeclineQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerDeclinedAt: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      businessId: true,
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted and cannot be declined.", 409);
  }
  if (quote.customerDeclinedAt) {
    throw new ApiError("This quotation has already been declined.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Quotation already has status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name?.trim() || null;
  const reason = input.reason?.trim() || null;

  // Update share link
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      declinedAt: now,
      declineReason: reason,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
    },
  });

  // Update quotation
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "REJECTED",
      customerDeclinedAt: now,
      customerDeclineReason: reason,
    },
  });

  await writeAudit({
    action: "quote.declined_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      declineReason: reason,
      shareLinkId: link.id,
    },
    ip: input.ipAddress ?? null,
  });

  // Notify business owner (best-effort, non-blocking)
  void sendQuoteDeclinedNotification(quote.businessId, quote.quoteNumber, reason).catch(() => {});

  log("info", "shares.quote_declined", {
    quoteNumber: quote.quoteNumber,
    declineReason: reason,
    token: token.slice(0, 8) + "...",
  });

  return {
    declinedAt: now,
    quoteNumber: quote.quoteNumber,
    status: "REJECTED" as const,
  };
}