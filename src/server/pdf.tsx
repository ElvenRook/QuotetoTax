import "server-only";

import { renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { logoDataUri } from "@/lib/utils";
import { getQuoteForOwner } from "@/server/quotations";
import { getInvoiceForOwner } from "@/server/invoices";
import { QuotationPdf, type PdfBusinessInfo, type PdfClientInfo } from "@/components/pdf/QuotationPdf";
import { InvoicePdf } from "@/components/pdf/InvoicePdf";
import { CreditNotePdf } from "@/components/pdf/CreditNotePdf";
import { PurchaseOrderPdf, type PoLineItem } from "@/components/pdf/PurchaseOrderPdf";
import { getPurchaseOrder } from "@/server/purchase-orders";

export type { PdfBusinessInfo, PdfClientInfo };

/**
 * Render an A4 PDF for the given owner's quotation.
 * Loads the quote (with client) + business + settings, then renders.
 * Throws ApiError(404) if the quote/business does not belong to the owner.
 */
export async function renderQuotePdf(ownerId: string, businessId: string, quotationId: string): Promise<Buffer> {
  const quote = await getQuoteForOwner(ownerId, businessId, quotationId);
  if (!quote) throw new ApiError("Quotation not found", 404);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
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
          brandColor: true,
        },
      },
    },
  });

  if (!business) throw new ApiError("No business profile found", 404);

  const logo = logoDataUri(business.logoData, business.logoMimeType);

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
    logoDataUri: logo,
    brandColor: business.settings?.brandColor ?? null,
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
  businessId: string,
  quotationId: string,
  signatureDataUrl: string,
  signatureName: string,
  signatureIp: string | null,
): Promise<Buffer> {
  const quote = await getQuoteForOwner(ownerId, businessId, quotationId);
  if (!quote) throw new ApiError("Quotation not found", 404);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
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
          brandColor: true,
        },
      },
    },
  });

  if (!business) throw new ApiError("No business profile found", 404);

  const logo = logoDataUri(business.logoData, business.logoMimeType);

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
    logoDataUri: logo,
    brandColor: business.settings?.brandColor ?? null,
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
export async function renderInvoicePdf(ownerId: string, businessId: string, invoiceId: string): Promise<Buffer> {
  const invoice = await getInvoiceForOwner(ownerId, businessId, invoiceId);
  if (!invoice) throw new ApiError("Invoice not found", 404);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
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
          brandColor: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const logo = logoDataUri(business.logoData, business.logoMimeType);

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
    logoDataUri: logo,
    brandColor: business.settings?.brandColor ?? null,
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
export async function renderCreditNotePdf(ownerId: string, businessId: string, creditNoteId: string): Promise<Buffer> {
  const creditNote = await getInvoiceForOwner(ownerId, businessId, creditNoteId);
  if (!creditNote || creditNote.type !== "CREDIT_NOTE") throw new ApiError("Credit note not found", 404);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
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
          brandColor: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const logo = logoDataUri(business.logoData, business.logoMimeType);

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
    logoDataUri: logo,
    brandColor: business.settings?.brandColor ?? null,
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
    const original = await getInvoiceForOwner(ownerId, businessId, creditNote.creditNoteOfId).catch(() => null);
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

/**
 * Render an A4 PDF for the given owner's purchase order.
 * Loads the PO (with supplier) + business + settings, then renders.
 */
export async function renderPurchaseOrderPdf(ownerId: string, businessId: string, poId: string): Promise<Buffer> {
  const po = await getPurchaseOrder(businessId, poId);
  if (!po) throw new ApiError("Purchase order not found", 404);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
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
      settings: { select: { brandColor: true } },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  // Load full supplier details
  let supplier: {
    name: string;
    contactName: string | null;
    email: string | null;
    phone: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    county: string | null;
    postcode: string | null;
    vatNumber: string | null;
  } | null = null;
  if (po.supplierId) {
    supplier = await db.supplier.findFirst({
      where: { id: po.supplierId, businessId },
      select: {
        name: true,
        contactName: true,
        email: true,
        phone: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        county: true,
        postcode: true,
        vatNumber: true,
      },
    });
  }

  const logo = logoDataUri(business.logoData, business.logoMimeType);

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
    vatNumber: business.vatNumber,
    logoDataUri: logo,
    brandColor: business.settings?.brandColor ?? null,
  };

  const lineItems: PoLineItem[] = po.lineItems.map((li: { description: string; quantity: number; unit: string; unitCostPence: number }) => ({
    description: li.description,
    quantity: Number(li.quantity),
    unit: li.unit,
    unitCostPence: Number(li.unitCostPence),
    totalPence: Number(li.quantity) * Number(li.unitCostPence),
  }));

  const totalMaterialPence = lineItems
    .filter(i => i.description.toLowerCase().includes("material") || i.description.toLowerCase().includes("supply"))
    .reduce((sum, i) => sum + i.totalPence, 0);

  const totalLabourPence = lineItems
    .filter(i => i.description.toLowerCase().includes("labour") || i.description.toLowerCase().includes("install"))
    .reduce((sum, i) => sum + i.totalPence, 0);

  const pdf = await renderToBuffer(
    <PurchaseOrderPdf
      poNumber={po.poNumber}
      status={po.status}
      expectedDelivery={po.expectedDate ? new Date(po.expectedDate) : null}
      business={businessInfo}
      supplierName={supplier?.name ?? po.supplierName ?? "Unknown Supplier"}
      supplierContactName={supplier?.contactName ?? null}
      supplierEmail={supplier?.email ?? null}
      supplierAddressLine1={supplier?.addressLine1 ?? null}
      supplierAddressLine2={supplier?.addressLine2 ?? null}
      supplierCity={supplier?.city ?? null}
      supplierCounty={supplier?.county ?? null}
      supplierPostcode={supplier?.postcode ?? null}
      supplierPhone={supplier?.phone ?? null}
      supplierVatNumber={supplier?.vatNumber ?? null}
      lineItems={lineItems}
      totalMaterialPence={totalMaterialPence}
      totalLabourPence={totalLabourPence}
      totalVatPence={0}
      grandTotalPence={po.totalPence}
      notes={po.notes}
    />,
  );

  return Buffer.from(pdf);
}

// ---------------------------------------------------------------------------
// Certificate PDF Rendering
// ---------------------------------------------------------------------------

import { getCertificate } from "@/server/certificates";
import { CertificatePdf } from "@/components/pdf/CertificatePdf";
import { Cp12Pdf } from "@/components/pdf/Cp12Pdf";
import { EicrPdf } from "@/components/pdf/EicrPdf";
import { EicPdf } from "@/components/pdf/EicPdf";
import { MinorWorksPdf } from "@/components/pdf/MinorWorksPdf";
import { Cp14Pdf } from "@/components/pdf/Cp14Pdf";
import { OilInstallPdf } from "@/components/pdf/OilInstallPdf";
import { PatTestPdf } from "@/components/pdf/PatTestPdf";
import { BoilerServicePdf } from "@/components/pdf/BoilerServicePdf";
import { LegionellaPdf } from "@/components/pdf/LegionellaPdf";
import { FireRiskPdf } from "@/components/pdf/FireRiskPdf";
import { CommercialGasPdf } from "@/components/pdf/CommercialGasPdf";
import { EmergencyLightPdf } from "@/components/pdf/EmergencyLightPdf";
import { FireAlarmPdf } from "@/components/pdf/FireAlarmPdf";
import { EvChargerPdf } from "@/components/pdf/EvChargerPdf";
import { SolarPvPdf } from "@/components/pdf/SolarPvPdf";
import type { CertificatePdfBusinessInfo } from "@/components/pdf/CertificatePdf";

/**
 * Render a PDF for the given certificate.
 * Selects the appropriate template based on certificate type.
 */
export async function renderCertificatePdf(businessId: string, certificateId: string): Promise<Buffer> {
  const cert = await getCertificate(businessId, certificateId);

  const business = await db.business.findFirst({
    where: { id: businessId, deletedAt: null },
    select: {
      name: true,
      contactName: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      county: true,
      postcode: true,
      phone: true,
      email: true,
      registrationNo: true,
      logoData: true,
      logoMimeType: true,
      settings: {
        select: {
          gasSafeRegistrationNumber: true,
          niceicRegistrationNumber: true,
          ecaRegistrationNumber: true,
        },
      },
    },
  });

  if (!business) throw new ApiError("Business not found", 404);

  const businessInfo: CertificatePdfBusinessInfo = {
    name: business.name,
    contactName: business.contactName,
    addressLine1: business.addressLine1,
    addressLine2: business.addressLine2,
    city: business.city,
    county: business.county,
    postcode: business.postcode,
    phone: business.phone,
    email: business.email,
    registrationNo: business.registrationNo,
    gasSafeRegistrationNumber: business.settings?.gasSafeRegistrationNumber,
    niceicRegistrationNumber: business.settings?.niceicRegistrationNumber,
    ecaRegistrationNumber: business.settings?.ecaRegistrationNumber,
    logoDataUri: business.logoData && business.logoMimeType
      ? `data:${business.logoMimeType};base64,${Buffer.from(business.logoData).toString("base64")}`
      : null,
  };

  let PdfComponent;

  switch (cert.certificateType) {
    // Gas & Oil
    case "CP12":
      PdfComponent = Cp12Pdf;
      break;
    case "CP14":
      PdfComponent = Cp14Pdf;
      break;
    case "OIL_INSTALL":
      PdfComponent = OilInstallPdf;
      break;
    // Electrical
    case "EICR":
      PdfComponent = EicrPdf;
      break;
    case "EIC":
      PdfComponent = EicPdf;
      break;
    case "MINOR_WORKS":
      PdfComponent = MinorWorksPdf;
      break;
    case "PAT":
      PdfComponent = PatTestPdf;
      break;
    // Gas & Oil — service
    case "BOILER_SERVICE":
      PdfComponent = BoilerServicePdf;
      break;
    case "LEGIONELLA":
      PdfComponent = LegionellaPdf;
      break;
    case "FIRE_RISK":
      PdfComponent = FireRiskPdf;
      break;
    case "COMMERCIAL_GAS":
      PdfComponent = CommercialGasPdf;
      break;
    case "EMERGENCY_LIGHT":
      PdfComponent = EmergencyLightPdf;
      break;
    case "FIRE_ALARM":
      PdfComponent = FireAlarmPdf;
      break;
    case "EV_CHARGER":
      PdfComponent = EvChargerPdf;
      break;
    case "SOLAR_PV":
      PdfComponent = SolarPvPdf;
      break;
    // All other types fall back to generic template
    default:
      PdfComponent = CertificatePdf;
      break;
  }

  const pdf = await renderToBuffer(
    <PdfComponent
      certificate={cert}
      business={businessInfo}
    />,
  );

  return Buffer.from(pdf);
}
