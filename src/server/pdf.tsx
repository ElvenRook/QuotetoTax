import { renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getQuoteForOwner } from "@/server/quotations";
import { getInvoiceForOwner } from "@/server/invoices";
import { QuotationPdf, type PdfBusinessInfo, type PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { InvoicePdf } from "@/components/pdf/InvoicePdf";
import { CreditNotePdf } from "@/components/pdf/CreditNotePdf";

export type { PdfBusinessInfo, PdfClientInfo };

/**
 * Render an A4 PDF for the given owner's quotation.
 * Loads the quote (with client) + business + settings, then renders.
 * Throws ApiError(404) if the quote/business does not belong to the owner.
 */
export async function renderQuotePdf(ownerId: string, quotationId: string): Promise<Buffer> {
  const quote = await getQuoteForOwner(ownerId, quotationId);
  if (!quote) throw new ApiError("Quotation not found", 404);

  const business = await db.business.findFirst({
    where: { ownerId, deletedAt: null },
    select: {
      id: true,
      name: true,
      contactName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      phone: true,
      email: true,
      website: true,
      registrationNo: true,
      vatNumber: true,
      logoData: true,
      logoMimeType: true,
      settings: {
        select: {
          vatRateBp: true,
          vatNumber: true,
          paymentTerms: true,
          defaultTermsAndConditions: true,
          includeCancellationNotice: true,
          defaultVariationClause: true,
          defaultDayRatePence: true,
          defaultCalloutRatePence: true,
          priceFluctuationThresholdBp: true,
          priceFixPeriodDays: true,
          defaultDepositPercentBp: true,
          requireDeposit: true,
          bankAccountName: true,
          bankSortCode: true,
          bankAccountNumber: true,
          bankName: true,
          businessHours: true,
        },
      },
    },
  });

  if (!business) throw new ApiError("No business profile found", 404);

  const logoDataUri = business.logoData
    ? `data:${business.logoMimeType ?? "image/png"};base64,${Buffer.from(business.logoData).toString("base64")}`
    : null;

  const businessInfo: PdfBusinessInfo = {
    name: business.name,
    contactName: business.contactName,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    city: business.city,
    county: business.county,
    postcode: business.postcode,
    phone: business.phone,
    email: business.email,
    website: business.website,
    businessHours: business.settings?.businessHours ?? null,
    registrationNo: business.registrationNo,
    vatNumber: business.vatNumber,
    logoDataUri,
  };

  const clientInfo: PdfClientInfo | null = quote.clientId
    ? await db.client.findFirst({
        where: { id: quote.clientId, businessId: business.id, deletedAt: null },
        select: {
          name: true,
          companyName: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          county: true,
          postcode: true,
          phone: true,
          email: true,
        },
      })
    : null;

  const pdf = await renderToBuffer(
    <QuotationPdf
      quote={quote}
      business={businessInfo}
      client={clientInfo}
      paymentTerms={quote.paymentTerms || business.settings?.paymentTerms || undefined}
      termsAndConditions={business.settings?.defaultTermsAndConditions ?? undefined}
      bankAccountName={business.settings?.bankAccountName ?? undefined}
      bankSortCode={business.settings?.bankSortCode ?? undefined}
      bankAccountNumber={business.settings?.bankAccountNumber ?? undefined}
      bankName={business.settings?.bankName ?? undefined}
      issuedAt={quote.issuedAt ? new Date(quote.issuedAt) : null}
      showCancellationNotice={business.settings?.includeCancellationNotice ?? true}
      businessEmail={business.email ?? undefined}
      variationClause={business.settings?.defaultVariationClause ?? undefined}
      dayRatePence={business.settings?.defaultDayRatePence != null ? Number(business.settings.defaultDayRatePence) : null}
      calloutRatePence={business.settings?.defaultCalloutRatePence != null ? Number(business.settings.defaultCalloutRatePence) : null}
      priceFixPeriodDays={business.settings?.priceFixPeriodDays ?? 30}
      priceFluctuationThresholdBp={business.settings?.priceFluctuationThresholdBp ?? 500}
      depositPercentBp={quote.depositPercentBp ?? business.settings?.defaultDepositPercentBp ?? null}
      requireDeposit={business.settings?.requireDeposit ?? false}
      grandTotalPence={quote.grandTotalPence != null ? Number(quote.grandTotalPence) : null}
      paymentScheduleJson={quote.paymentScheduleJson ?? null}
    />,
  );

  return Buffer.from(pdf);
}

/**
 * Render an A4 PDF for the given owner's quotation with a digital signature embedded.
 * The signature image (PNG data URL) is rendered in a signed acceptance block at the bottom.
 */
export async function renderSignedQuotePdf(
  ownerId: string,
  quotationId: string,
  signatureDataUrl: string,
  signatureName: string,
  signatureIp: string | null,
): Promise<Buffer> {
  const quote = await getQuoteForOwner(ownerId, quotationId);
  if (!quote) throw new ApiError("Quotation not found", 404);

  const business = await db.business.findFirst({
    where: { ownerId, deletedAt: null },
    select: {
      id: true,
      name: true,
      contactName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      phone: true,
      email: true,
      website: true,
      registrationNo: true,
      vatNumber: true,
      logoData: true,
      logoMimeType: true,
      settings: {
        select: {
          vatRateBp: true,
          vatNumber: true,
          paymentTerms: true,
          defaultTermsAndConditions: true,
          includeCancellationNotice: true,
          bankAccountName: true,
          bankSortCode: true,
          bankAccountNumber: true,
          bankName: true,
          businessHours: true,
          defaultVariationClause: true,
          defaultDayRatePence: true,
          defaultCalloutRatePence: true,
          priceFixPeriodDays: true,
          priceFluctuationThresholdBp: true,
          defaultDepositPercentBp: true,
          requireDeposit: true,
        },
      },
    },
  });

  if (!business) throw new ApiError("No business profile found", 404);

  const logoDataUri = business.logoData
    ? `data:${business.logoMimeType ?? "image/png"};base64,${Buffer.from(business.logoData).toString("base64")}`
    : null;

  const businessInfo: PdfBusinessInfo = {
    name: business.name,
    contactName: business.contactName,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    city: business.city,
    county: business.county,
    postcode: business.postcode,
    phone: business.phone,
    email: business.email,
    website: business.website,
    businessHours: business.settings?.businessHours ?? null,
    registrationNo: business.registrationNo,
    vatNumber: business.vatNumber,
    logoDataUri,
  };

  const clientInfo: PdfClientInfo | null = quote.clientId
    ? await db.client.findFirst({
        where: { id: quote.clientId, businessId: business.id, deletedAt: null },
        select: {
          name: true,
          companyName: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          county: true,
          postcode: true,
          phone: true,
          email: true,
        },
      })
    : null;

  const signatureDate = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const pdf = await renderToBuffer(
    <QuotationPdf
      quote={quote}
      business={businessInfo}
      client={clientInfo}
      paymentTerms={quote.paymentTerms || business.settings?.paymentTerms || undefined}
      termsAndConditions={business.settings?.defaultTermsAndConditions ?? undefined}
      bankAccountName={business.settings?.bankAccountName ?? undefined}
      bankSortCode={business.settings?.bankSortCode ?? undefined}
      bankAccountNumber={business.settings?.bankAccountNumber ?? undefined}
      bankName={business.settings?.bankName ?? undefined}
      issuedAt={quote.issuedAt ? new Date(quote.issuedAt) : null}
      signatureImageUri={signatureDataUrl}
      signatureName={signatureName}
      signatureDate={signatureDate}
      signatureIp={signatureIp}
      showCancellationNotice={business.settings?.includeCancellationNotice ?? true}
      earlyStartConsent={quote.earlyStartConsent}
      earlyStartConsentDate={quote.earlyStartConsentAt ?? null}
      earlyStartConsentIp={quote.earlyStartConsentIp ?? null}
      businessEmail={business.email ?? undefined}
      variationClause={business.settings?.defaultVariationClause ?? undefined}
      dayRatePence={business.settings?.defaultDayRatePence != null ? Number(business.settings.defaultDayRatePence) : null}
      calloutRatePence={business.settings?.defaultCalloutRatePence != null ? Number(business.settings.defaultCalloutRatePence) : null}
      priceFixPeriodDays={business.settings?.priceFixPeriodDays ?? 30}
      priceFluctuationThresholdBp={business.settings?.priceFluctuationThresholdBp ?? 500}
      depositPercentBp={quote.depositPercentBp ?? business.settings?.defaultDepositPercentBp ?? null}
      requireDeposit={business.settings?.requireDeposit ?? false}
      grandTotalPence={quote.grandTotalPence != null ? Number(quote.grandTotalPence) : null}
      paymentScheduleJson={quote.paymentScheduleJson ?? null}
    />,
  );

  return Buffer.from(pdf);
}

/**
 * Render an A4 invoice PDF for the given owner's invoice.
 * Loads the invoice (with client + payments) + business + settings, then renders.
 */
export async function renderInvoicePdf(ownerId: string, invoiceId: string): Promise<Buffer> {
  const invoice = await getInvoiceForOwner(ownerId, invoiceId);
  if (!invoice) throw new ApiError("Invoice not found", 404);

  const business = await db.business.findFirst({
    where: { ownerId, deletedAt: null },
    select: {
      id: true,
      name: true,
      contactName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      phone: true,
      email: true,
      website: true,
      registrationNo: true,
      vatNumber: true,
      logoData: true,
      logoMimeType: true,
      settings: {
        select: {
          vatNumber: true,
          bankAccountName: true,
          bankSortCode: true,
          bankAccountNumber: true,
          bankName: true,
          defaultTermsAndConditions: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const logoDataUri = business.logoData
    ? `data:${business.logoMimeType ?? "image/png"};base64,${Buffer.from(business.logoData).toString("base64")}`
    : null;

  const businessInfo: PdfBusinessInfo = {
    name: business.name,
    contactName: business.contactName,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    city: business.city,
    county: business.county,
    postcode: business.postcode,
    phone: business.phone,
    email: business.email,
    website: business.website,
    registrationNo: business.registrationNo,
    vatNumber: invoice.isVatRegistered ? (invoice.vatNumber ?? business.vatNumber) : null,
    logoDataUri,
  };

  // Bill-to from the immutable snapshot (client address, site-address fallback
  // at creation), falling back to the live client record for legacy invoices
  // created before snapshots existed.
  const liveClient = invoice.client;
  const clientInfo: PdfClientInfo | null =
    invoice.billToName || liveClient
      ? {
          name: invoice.billToName ?? liveClient?.name ?? "",
          companyName: invoice.billToCompanyName ?? liveClient?.companyName,
          addressLine1: invoice.billToAddressLine1 ?? liveClient?.addressLine1,
          addressLine2: invoice.billToAddressLine2 ?? liveClient?.addressLine2,
          city: invoice.billToCity ?? liveClient?.city,
          county: invoice.billToCounty ?? liveClient?.county,
          postcode: invoice.billToPostcode ?? liveClient?.postcode,
          phone: invoice.billToPhone ?? liveClient?.phone,
          email: invoice.billToEmail ?? liveClient?.email,
        }
      : null;

  const pdf = await renderToBuffer(
    <InvoicePdf
      invoice={invoice}
      business={businessInfo}
      client={clientInfo}
      bankAccountName={business.settings?.bankAccountName ?? undefined}
      bankSortCode={business.settings?.bankSortCode ?? undefined}
      bankAccountNumber={business.settings?.bankAccountNumber ?? undefined}
      bankName={business.settings?.bankName ?? undefined}
      termsAndConditions={business.settings?.defaultTermsAndConditions ?? undefined}
    />,
  );

  return Buffer.from(pdf);
}

/**
 * Render an A4 credit note PDF for the given owner's credit note.
 * Loads the credit note (with client) + business + settings, then renders.
 */
export async function renderCreditNotePdf(ownerId: string, creditNoteId: string): Promise<Buffer> {
  const creditNote = await getInvoiceForOwner(ownerId, creditNoteId);
  if (!creditNote || creditNote.type !== "CREDIT_NOTE") throw new ApiError("Credit note not found", 404);

  const business = await db.business.findFirst({
    where: { ownerId, deletedAt: null },
    select: {
      id: true,
      name: true,
      contactName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      phone: true,
      email: true,
      website: true,
      registrationNo: true,
      vatNumber: true,
      logoData: true,
      logoMimeType: true,
      settings: {
        select: {
          vatNumber: true,
          bankAccountName: true,
          bankSortCode: true,
          bankAccountNumber: true,
          bankName: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const logoDataUri = business.logoData
    ? `data:${business.logoMimeType ?? "image/png"};base64,${Buffer.from(business.logoData).toString("base64")}`
    : null;

  const businessInfo: PdfBusinessInfo = {
    name: business.name,
    contactName: business.contactName,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    city: business.city,
    county: business.county,
    postcode: business.postcode,
    phone: business.phone,
    email: business.email,
    website: business.website,
    registrationNo: business.registrationNo,
    vatNumber: creditNote.isVatRegistered ? (creditNote.vatNumber ?? business.vatNumber) : null,
    logoDataUri,
  };

  const liveClient = creditNote.client;
  const clientInfo: PdfClientInfo | null =
    creditNote.billToName || liveClient
      ? {
          name: creditNote.billToName ?? liveClient?.name ?? "",
          companyName: creditNote.billToCompanyName ?? liveClient?.companyName,
          addressLine1: creditNote.billToAddressLine1 ?? liveClient?.addressLine1,
          addressLine2: creditNote.billToAddressLine2 ?? liveClient?.addressLine2,
          city: creditNote.billToCity ?? liveClient?.city,
          county: creditNote.billToCounty ?? liveClient?.county,
          postcode: creditNote.billToPostcode ?? liveClient?.postcode,
          phone: creditNote.billToPhone ?? liveClient?.phone,
          email: creditNote.billToEmail ?? liveClient?.email,
        }
      : null;

  // Load the original invoice for reference
  let originalInvoiceNumber: string | null = null;
  let originalIssuedAt: string | null = null;
  if (creditNote.creditNoteOfId) {
    const original = await getInvoiceForOwner(ownerId, creditNote.creditNoteOfId).catch(() => null);
    if (original) {
      originalInvoiceNumber = original.invoiceNumber;
      originalIssuedAt = original.issuedAt;
    }
  }

  // For now, reuse InvoicePdf with a flag — will be replaced with CreditNotePdf in Phase 4
  const pdf = await renderToBuffer(
    <CreditNotePdf
      creditNote={creditNote}
      business={businessInfo}
      client={clientInfo}
      originalInvoiceNumber={originalInvoiceNumber}
      originalIssuedAt={originalIssuedAt}
    />,
  );

  return Buffer.from(pdf);
}
