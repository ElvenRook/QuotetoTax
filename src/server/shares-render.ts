import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { toNum, logoDataUri } from "@/lib/utils";
import { env } from "@/lib/env";
import { isHttpUrl } from "@/lib/url";
import { buildPaymentReference } from "@/server/bank-details";
import { getShareLink } from "./shares-core";
import { QUOTE_INCLUDE } from "./quotations-types";
import { projectVariationForQuote } from "./variations";
import type { LineItemCategory, ShareDocumentType } from "@prisma/client";
import type { VariationStatus } from "@/lib/variations";

/** Customer-facing payload for a shared variation link (documentType VARIATION).
 *  Carries the exact figures approving commits the customer to — projected with
 *  the same calc engine that writes the totals (no drift, see variations.ts). */
export interface VariationShareView {
  id: string;
  title: string;
  description: string | null;
  category: LineItemCategory;
  amountPence: number;
  status: VariationStatus;
  sentAt: string | null;
  acceptedAt: string | null;
  acceptedByName: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  /** Parent contract reference (quote number of the job this varies). */
  quoteNumber: string;
  jobTitle: string | null;
  beforeGrandTotalPence: number;
  afterGrandTotalPence: number;
  netDeltaPence: number;
  vatDeltaPence: number;
  grandDeltaPence: number;
  contractGrandTotalPence: number;
  /** True when the job already has an issued invoice — approving won't change it. */
  invoiceIssued: boolean;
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
    brandColor: string | null;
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
  /** Exact reference the client must use so bank imports auto-match this
   *  invoice (`bankPaymentReference/invoiceNumber`, else the invoice number). */
  paymentReference: string | null;
  /** Business's own payment page (Stripe Payment Link, PayPal, etc.). */
  paymentLinkUrl: string | null;
  /** True when the business's connected Stripe account can take a card
   *  payment for this invoice right now. */
  cardPaymentAvailable: boolean;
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
  // Variation share (documentType "VARIATION") — only present for variation links.
  variation?: VariationShareView;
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
                brandColor: true,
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
        logoDataUri: logoDataUri(quote.business.logoData, quote.business.logoMimeType),
        contactName: quote.business.contactName ?? null,
        addressLine1: quote.business.addressLine1 ?? null,
        addressLine2: quote.business.addressLine2 ?? null,
        city: quote.business.city ?? null,
        postcode: quote.business.postcode ?? null,
        website: quote.business.website ?? null,
        businessHours: settings?.businessHours ?? null,
        registrationNo: quote.business.registrationNo ?? null,
        vatNumber: quote.business.vatNumber ?? null,
        brandColor: settings?.brandColor ?? null,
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
      paymentReference: null,
      paymentLinkUrl: null,
      cardPaymentAvailable: false,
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

  // VARIATION branch — customer approval view for a job variation link.
  if (link.documentType === "VARIATION") {
    return getVariationShareView(link);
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
                brandColor: true,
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
        logoDataUri: logoDataUri(cn.business.logoData, cn.business.logoMimeType),
        contactName: cn.business.contactName ?? null,
        addressLine1: cn.business.addressLine1 ?? null,
        addressLine2: cn.business.addressLine2 ?? null,
        city: cn.business.city ?? null,
        postcode: cn.business.postcode ?? null,
        website: cn.business.website ?? null,
        businessHours: settings?.businessHours ?? null,
        registrationNo: cn.business.registrationNo ?? null,
        vatNumber: cn.business.vatNumber ?? null,
        brandColor: settings?.brandColor ?? null,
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
      paymentReference: null,
      paymentLinkUrl: null,
      cardPaymentAvailable: false,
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

  // CERTIFICATE branch
  if (link.documentType === "CERTIFICATE") {
    return getCertificateShareView(link);
  }

  const invoice = await db.invoice.findFirst({
    where: { id: link.invoiceId ?? "", businessId: link.businessId },
    select: {
      invoiceNumber: true,
      type: true,
      clientId: true,
      billToEmail: true,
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
      payments: { select: { amountPence: true, status: true } },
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
                bankPaymentReference: true,
                paymentLinkUrl: true,
                stripeEnabled: true,
                stripeAccountId: true,
                stripeChargesEnabled: true,
                stripeOnboardingStatus: true,
                defaultTermsAndConditions: true,
                businessHours: true,
                brandColor: true,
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

  const paid = invoice.payments
    .filter((p) => p.status !== "BOUNCED")
    .reduce((acc, p) => acc + Number(p.amountPence), 0);
  const grand = toNum(invoice.grandTotalPence) ?? 0;
  const settings = invoice.business.settings;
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
      logoDataUri: logoDataUri(invoice.business.logoData, invoice.business.logoMimeType),
      contactName: invoice.business.contactName ?? null,
      addressLine1: invoice.business.addressLine1 ?? null,
      addressLine2: invoice.business.addressLine2 ?? null,
      city: invoice.business.city ?? null,
      postcode: invoice.business.postcode ?? null,
      website: invoice.business.website ?? null,
      businessHours: settings?.businessHours ?? null,
      registrationNo: invoice.business.registrationNo ?? null,
      vatNumber: invoice.business.vatNumber ?? null,
      brandColor: settings?.brandColor ?? null,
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
    paymentReference: buildPaymentReference(settings?.bankPaymentReference, invoice.invoiceNumber),
    // Only http(s) links are ever rendered as an href on the public page.
    paymentLinkUrl: isHttpUrl(settings?.paymentLinkUrl) ? settings.paymentLinkUrl : null,
    // Card checkout needs a connected, charges-enabled Stripe account, a
    // platform key, and a client to attach the Stripe customer to.
    cardPaymentAvailable:
      Boolean(invoice.clientId) &&
      Boolean(env.stripeSecretKey) &&
      Boolean(
        settings?.stripeEnabled &&
          settings.stripeAccountId &&
          settings.stripeChargesEnabled &&
          settings.stripeOnboardingStatus === "active",
      ),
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

// Certificate share view
async function getCertificateShareView(link: { certificateId: string | null; businessId: string }): Promise<ShareViewDto> {
  if (!link.certificateId) throw new ApiError("Certificate share link missing certificate reference", 400);

  const cert = await db.certificate.findFirst({
    where: { id: link.certificateId, businessId: link.businessId },
    select: {
      certificateNumber: true,
      certificateType: true,
      customLabel: true,
      status: true,
      inspectionDate: true,
      validUntil: true,
      propertyAddressLine1: true,
      propertyAddressLine2: true,
      propertyCity: true,
      propertyPostcode: true,
      engineerName: true,
      engineerRegNumber: true,
      business: {
        select: {
          name: true,
          phone: true,
          email: true,
          logoData: true,
          logoMimeType: true,
          contactName: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          postcode: true,
          registrationNo: true,
          settings: {
            select: {
              gasSafeRegistrationNumber: true,
              niceicRegistrationNumber: true,
              ecaRegistrationNumber: true,
            },
          },
        },
      },
    },
  });
  if (!cert) throw new ApiError("Certificate not found", 404);

  const certTypeLabels: Record<string, string> = {
    // Gas & Oil
    CP12: "Gas Safety Certificate",
    CP14: "Gas Warning Notice",
    BOILER_INSTALL: "Boiler Installation Certificate",
    BOILER_SERVICE: "Boiler Service Record",
    COMMERCIAL_GAS: "Commercial Catering Gas Inspection",
    OIL_INSTALL: "Oil Installation Completion Report (CD/10)",
    OIL_SERVICE: "Oil Service & Commissioning Report (CD/11)",
    OIL_LANDLORD: "Landlord Oil Installation Safety Check (CD/12)",
    OIL_WARNING: "Oil Warning and Advice Notice (CD/14)",
    // Electrical
    EICR: "Electrical Installation Condition Report",
    EIC: "Electrical Installation Certificate",
    MINOR_WORKS: "Minor Works Certificate",
    PAT: "PAT Test Certificate",
    DANGER_NOTICE: "Electrical Danger Notice",
    EV_CHARGER: "EV Charger Installation Certificate",
    SOLAR_PV: "Solar PV Installation Certificate",
    // Fire Safety
    FIRE_ALARM: "Fire Alarm Certificate",
    EMERGENCY_LIGHT: "Emergency Lighting Certificate",
    FIRE_RISK: "Fire Risk Assessment",
    // Safety & Access
    LEGIONELLA: "Legionella Risk Assessment",
    RISK_ASSESSMENT: "Risk Assessment",
    METHOD_STATEMENT: "Method Statement",
    ASBESTOS: "Asbestos Management Certificate",
    PASMA: "PASMA Certificate",
    IPAF: "IPAF Certificate",
    CSCS: "CSCS Card",
    // Water & Environmental
    WATER_REGS: "Water Regulations Certificate",
    F_GAS: "F-Gas Certificate",
    // Renewables & Energy
    MCS: "MCS Installation Certificate",
    EPC: "Energy Performance Certificate",
    // Catch-all
    UPLOAD: "Certificate",
  };

  return {
    documentType: "CERTIFICATE" as ShareDocumentType,
    number: cert.certificateNumber,
    title: cert.customLabel || certTypeLabels[cert.certificateType] || "Certificate",
    status: cert.status,
    currency: "GBP",
    issuedAt: cert.inspectionDate.toISOString(),
    validUntil: cert.validUntil ? cert.validUntil.toISOString() : null,
    dueAt: null,
    paymentTerms: null,
    netSubtotalPence: null,
    vatAmountPence: null,
    grandTotalPence: null,
    outstandingPence: null,
    business: {
      name: cert.business.name,
      phone: cert.business.phone,
      email: cert.business.email,
      logoDataUri: logoDataUri(cert.business.logoData, cert.business.logoMimeType),
      contactName: cert.business.contactName ?? null,
      addressLine1: cert.business.addressLine1 ?? null,
      addressLine2: cert.business.addressLine2 ?? null,
      city: cert.business.city ?? null,
      postcode: cert.business.postcode ?? null,
      website: null,
      businessHours: null,
      registrationNo: cert.business.registrationNo ?? null,
      vatNumber: null,
      brandColor: null,
    },
    client: null,
    lineItems: [],
    bankAccountName: null,
    bankSortCode: null,
    bankAccountNumber: null,
    bankName: null,
    paymentReference: null,
    paymentLinkUrl: null,
    cardPaymentAvailable: false,
    customerAcceptedAt: null,
    customerDeclinedAt: null,
    customerDeclineReason: null,
    acceptedByName: null,
    termsAndConditions: null,
    showCancellationNotice: false,
    businessEmail: cert.business.email ?? null,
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
    description: null,
    scopeOfWork: null,
    siteAddressLine1: cert.propertyAddressLine1 ?? null,
    siteCity: cert.propertyCity ?? null,
    sitePostcode: cert.propertyPostcode ?? null,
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
    revision: 0,
    creditNoteOfNumber: null,
    creditNoteReason: null,
  };
}

// ---------------------------------------------------------------------------
// Variation share view — what the customer sees on /s/<token> for a
// documentType VARIATION link. Top-level totals describe the variation itself
// (net/VAT/grand contribution); the `variation` block adds the projected
// contract totals before/after approval, computed with the same engine that
// would write them (src/server/quote-calc.ts → applyTotals).
// ---------------------------------------------------------------------------

type ShareLinkRow = Awaited<ReturnType<typeof getShareLink>>;

async function getVariationShareView(link: ShareLinkRow): Promise<ShareViewDto> {
  if (!link.variationId) throw new ApiError("Invalid share link", 400);

  const variation = await db.jobVariation.findFirst({
    where: { id: link.variationId, businessId: link.businessId },
  });
  if (!variation) throw new ApiError("Document not found", 404);

  const job = await db.jobCosting.findFirst({
    where: { id: variation.jobId, businessId: link.businessId },
    select: { title: true, invoiceId: true, quotationId: true },
  });
  if (!job) throw new ApiError("Document not found", 404);

  const quote = await db.quotation.findFirst({
    where: { id: job.quotationId, businessId: link.businessId },
    include: QUOTE_INCLUDE,
  });
  if (!quote) throw new ApiError("Document not found", 404);

  const business = await db.business.findFirst({
    where: { id: link.businessId },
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
          defaultTermsAndConditions: true,
          includeCancellationNotice: true,
          defaultDepositPercentBp: true,
          requireDeposit: true,
          defaultVariationClause: true,
          businessHours: true,
          brandColor: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("Business not found", 404);

  const projection = projectVariationForQuote(quote, variation);
  const settings = business.settings;
  const businessAddress =
    [business.addressLine1, business.addressLine2, business.city, business.county, business.postcode]
      .filter(Boolean)
      .join(", ") || null;

  return {
    documentType: "VARIATION",
    number: quote.quoteNumber,
    title: variation.title,
    status: variation.status,
    currency: quote.currency,
    issuedAt: variation.createdAt.toISOString(),
    validUntil: link.expiresAt.toISOString(),
    dueAt: null,
    paymentTerms: null,
    // Top-level totals describe THIS variation's contribution, not the contract.
    netSubtotalPence: Number(variation.amountPence),
    vatAmountPence: projection.vatDeltaPence,
    grandTotalPence: projection.grandDeltaPence,
    outstandingPence: null,
    business: {
      name: business.name,
      phone: business.phone,
      email: business.email,
      logoDataUri: logoDataUri(business.logoData, business.logoMimeType),
      contactName: business.contactName ?? null,
      addressLine1: business.addressLine1 ?? null,
      addressLine2: business.addressLine2 ?? null,
      city: business.city ?? null,
      postcode: business.postcode ?? null,
      website: business.website ?? null,
      businessHours: settings?.businessHours ?? null,
      registrationNo: business.registrationNo ?? null,
      vatNumber: business.vatNumber ?? null,
      brandColor: settings?.brandColor ?? null,
    },
    client: quote.client
      ? {
          name: quote.client.name,
          companyName: quote.client.companyName,
          addressLine1: null,
          city: null,
          postcode: null,
        }
      : null,
    lineItems: [],
    bankAccountName: null,
    bankSortCode: null,
    bankAccountNumber: null,
    bankName: null,
    paymentReference: null,
    paymentLinkUrl: null,
    cardPaymentAvailable: false,
    customerAcceptedAt: variation.acceptedAt ? variation.acceptedAt.toISOString() : null,
    customerDeclinedAt: variation.declinedAt ? variation.declinedAt.toISOString() : null,
    customerDeclineReason: variation.declineReason,
    acceptedByName: variation.acceptedByName,
    termsAndConditions: settings?.defaultTermsAndConditions ?? null,
    showCancellationNotice: settings?.includeCancellationNotice ?? false,
    businessEmail: business.email,
    businessAddress,
    earlyStartConsent: false,
    earlyStartConsentDate: null,
    earlyStartConsentIp: null,
    depositPercentBp: null,
    paymentScheduleJson: null,
    settings: {
      defaultDepositPercentBp: settings?.defaultDepositPercentBp ?? null,
      requireDeposit: settings?.requireDeposit ?? false,
    },
    description: null,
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
    variationClause: settings?.defaultVariationClause ?? null,
    dayRatePence: null,
    calloutRatePence: null,
    priceFixPeriodDays: null,
    priceFluctuationThresholdBp: null,
    discountPence: null,
    discountType: null,
    revision: quote.revision,
    creditNoteOfNumber: null,
    creditNoteReason: null,
    variation: {
      id: variation.id,
      title: variation.title,
      description: variation.description,
      category: variation.category,
      amountPence: Number(variation.amountPence),
      status: variation.status,
      sentAt: variation.sentAt ? variation.sentAt.toISOString() : null,
      acceptedAt: variation.acceptedAt ? variation.acceptedAt.toISOString() : null,
      acceptedByName: variation.acceptedByName,
      declinedAt: variation.declinedAt ? variation.declinedAt.toISOString() : null,
      declineReason: variation.declineReason,
      quoteNumber: quote.quoteNumber,
      jobTitle: job.title,
      beforeGrandTotalPence: projection.beforeGrandTotalPence,
      afterGrandTotalPence: projection.afterGrandTotalPence,
      netDeltaPence: projection.netDeltaPence,
      vatDeltaPence: projection.vatDeltaPence,
      grandDeltaPence: projection.grandDeltaPence,
      contractGrandTotalPence: toNum(quote.grandTotalPence) ?? 0,
      invoiceIssued: Boolean(job.invoiceId),
    },
  };
}
