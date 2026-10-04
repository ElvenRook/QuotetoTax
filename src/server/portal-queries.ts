import "server-only";

import { db } from "@/server/db";

// ---------------------------------------------------------------------------
// Portal data queries — all scoped by clientId for strict tenant isolation.
// The client can only ever see their own data.
// ---------------------------------------------------------------------------

export interface PortalQuotationSummary {
  id: string;
  quoteNumber: string;
  title: string;
  status: string;
  grandTotalPence: number | null;
  validUntil: string | null;
  issuedAt: string | null;
  updatedAt: string;
}

export interface PortalQuotationDetail extends PortalQuotationSummary {
  description: string;
  siteAddressLine1: string | null;
  siteCity: string | null;
  sitePostcode: string | null;
  startDate: string | null;
  completionDate: string | null;
  paymentTerms: string;
  lineItems: Array<{
    description: string;
    quantity: number;
    unit: string;
    totalPence: number | null;
  }>;
  netSubtotalPence: number | null;
  vatAmountPence: number | null;
  // Customer acceptance (portal sign/decline + legacy share-link acceptance)
  customerAcceptedAt: string | null;
  customerDeclinedAt: string | null;
  customerDeclineReason: string | null;
  acceptedByName: string | null;
  // Acceptance panel context (mirrors ShareViewDto)
  termsAndConditions: string | null;
  showCancellationNotice: boolean;
  businessName: string;
  businessEmail: string | null;
  businessAddress: string | null;
}

export interface PortalInvoiceSummary {
  id: string;
  invoiceNumber: string;
  title: string;
  status: string;
  type: string;
  grandTotalPence: number | null;
  issuedAt: string | null;
  dueAt: string | null;
  paidAt: string | null;
}

export interface PortalInvoiceDetail extends PortalInvoiceSummary {
  description: string;
  paymentTerms: string;
  lineItems: Array<{
    description: string;
    quantity: number;
    unit: string;
    totalPence: number | null;
  }>;
  netSubtotalPence: number | null;
  vatAmountPence: number | null;
  paidPence: number;
  outstandingPence: number;
}

export interface PortalJobSummary {
  id: string;
  title: string;
  date: string;
  endDate: string | null;
  status: string;
  location: string | null;
  notes: string | null;
  quotationNumber: string | null;
}

export interface PortalDashboardData {
  client: { name: string; companyName: string | null };
  activeQuotes: PortalQuotationSummary[];
  outstandingInvoices: PortalInvoiceSummary[];
  upcomingJobs: PortalJobSummary[];
  stats: {
    totalOutstandingPence: number;
    overdueCount: number;
    activeQuoteCount: number;
    upcomingJobCount: number;
  };
}

export async function getPortalDashboard(clientId: string, businessId: string): Promise<PortalDashboardData> {
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    select: { name: true, companyName: true },
  });
  if (!client) throw new Error("Client not found");

  const [quotations, invoices, jobs] = await Promise.all([
    db.quotation.findMany({
      where: {
        clientId,
        businessId,
        status: { in: ["SENT", "ACCEPTED"] },
      },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: {
        id: true,
        quoteNumber: true,
        title: true,
        status: true,
        grandTotalPence: true,
        validUntil: true,
        issuedAt: true,
        updatedAt: true,
      },
    }),
    db.invoice.findMany({
      where: {
        clientId,
        businessId,
        type: "INVOICE",
        status: { in: ["SENT", "PARTIAL", "OVERDUE"] },
      },
      orderBy: { dueAt: "asc" },
      take: 10,
      select: {
        id: true,
        invoiceNumber: true,
        title: true,
        status: true,
        type: true,
        grandTotalPence: true,
        issuedAt: true,
        dueAt: true,
        paidAt: true,
        payments: { select: { amountPence: true } },
      },
    }),
    db.calendarEvent.findMany({
      where: {
        businessId,
        quotation: { clientId },
        date: { gte: new Date() },
        status: { notIn: ["CANCELLED"] },
      },
      orderBy: { date: "asc" },
      take: 10,
      select: {
        id: true,
        title: true,
        date: true,
        endDate: true,
        status: true,
        location: true,
        notes: true,
        quotation: { select: { quoteNumber: true } },
      },
    }),
  ]);

  const invoiceSummaries: PortalInvoiceSummary[] = invoices.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    title: inv.title,
    status: inv.status,
    type: inv.type,
    grandTotalPence: inv.grandTotalPence !== null ? Number(inv.grandTotalPence) : null,
    issuedAt: inv.issuedAt?.toISOString() ?? null,
    dueAt: inv.dueAt?.toISOString() ?? null,
    paidAt: inv.paidAt?.toISOString() ?? null,
  }));

  let totalOutstandingPence = 0;
  let overdueCount = 0;
  for (const inv of invoices) {
    const paid = inv.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
    const outstanding = Math.max(Number(inv.grandTotalPence ?? 0) - paid, 0);
    totalOutstandingPence += outstanding;
    if (inv.status === "OVERDUE") overdueCount += 1;
  }

  return {
    client,
    activeQuotes: quotations.map((q) => ({
      id: q.id,
      quoteNumber: q.quoteNumber,
      title: q.title,
      status: q.status,
      grandTotalPence: q.grandTotalPence !== null ? Number(q.grandTotalPence) : null,
      validUntil: q.validUntil?.toISOString() ?? null,
      issuedAt: q.issuedAt?.toISOString() ?? null,
      updatedAt: q.updatedAt.toISOString(),
    })),
    outstandingInvoices: invoiceSummaries,
    upcomingJobs: jobs.map((j) => ({
      id: j.id,
      title: j.title,
      date: j.date.toISOString(),
      endDate: j.endDate?.toISOString() ?? null,
      status: j.status,
      location: j.location,
      notes: j.notes,
      quotationNumber: j.quotation?.quoteNumber ?? null,
    })),
    stats: {
      totalOutstandingPence,
      overdueCount,
      activeQuoteCount: quotations.length,
      upcomingJobCount: jobs.length,
    },
  };
}

export async function getPortalQuotationDetail(
  clientId: string,
  businessId: string,
  quotationId: string,
): Promise<PortalQuotationDetail> {
  const quote = await db.quotation.findFirst({
    where: { id: quotationId, clientId, businessId },
    include: {
      lineItems: {
        orderBy: { sortOrder: "asc" },
        select: {
          description: true,
          quantity: true,
          unit: true,
          totalPence: true,
        },
      },
      business: {
        select: {
          name: true,
          email: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          county: true,
          postcode: true,
          settings: {
            select: {
              defaultTermsAndConditions: true,
              includeCancellationNotice: true,
            },
          },
        },
      },
      shareLinks: {
        where: { acceptedAt: { not: null } },
        orderBy: { acceptedAt: "desc" },
        take: 1,
        select: { acceptedByName: true },
      },
    },
  });
  if (!quote) throw new Error("Quotation not found");

  const settings = quote.business.settings;
  const businessAddress =
    [
      quote.business.addressLine1,
      quote.business.addressLine2,
      quote.business.city,
      quote.business.county,
      quote.business.postcode,
    ]
      .filter(Boolean)
      .join(", ") || null;

  return {
    id: quote.id,
    quoteNumber: quote.quoteNumber,
    title: quote.title,
    status: quote.status,
    grandTotalPence: quote.grandTotalPence !== null ? Number(quote.grandTotalPence) : null,
    validUntil: quote.validUntil?.toISOString() ?? null,
    issuedAt: quote.issuedAt?.toISOString() ?? null,
    updatedAt: quote.updatedAt.toISOString(),
    description: quote.description,
    siteAddressLine1: quote.siteAddressLine1,
    siteCity: quote.siteCity,
    sitePostcode: quote.sitePostcode,
    startDate: quote.startDate?.toISOString() ?? null,
    completionDate: quote.completionDate?.toISOString() ?? null,
    paymentTerms: quote.paymentTerms,
    lineItems: quote.lineItems.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      totalPence: li.totalPence !== null ? Number(li.totalPence) : null,
    })),
    netSubtotalPence: quote.netSubtotalPence !== null ? Number(quote.netSubtotalPence) : null,
    vatAmountPence: quote.vatAmountPence !== null ? Number(quote.vatAmountPence) : null,
    customerAcceptedAt: quote.customerAcceptedAt?.toISOString() ?? null,
    customerDeclinedAt: quote.customerDeclinedAt?.toISOString() ?? null,
    customerDeclineReason: quote.customerDeclineReason ?? null,
    acceptedByName: quote.customerAcceptedByName ?? quote.shareLinks[0]?.acceptedByName ?? null,
    termsAndConditions: settings?.defaultTermsAndConditions ?? null,
    showCancellationNotice: settings?.includeCancellationNotice ?? true,
    businessName: quote.business.name,
    businessEmail: quote.business.email ?? null,
    businessAddress,
  };
}

export async function getPortalQuotations(
  clientId: string,
  businessId: string,
): Promise<PortalQuotationSummary[]> {
  const quotes = await db.quotation.findMany({
    where: {
      clientId,
      businessId,
      status: { notIn: ["DRAFT", "ARCHIVED"] },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      quoteNumber: true,
      title: true,
      status: true,
      grandTotalPence: true,
      validUntil: true,
      issuedAt: true,
      updatedAt: true,
    },
  });

  return quotes.map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title,
    status: q.status,
    grandTotalPence: q.grandTotalPence !== null ? Number(q.grandTotalPence) : null,
    validUntil: q.validUntil?.toISOString() ?? null,
    issuedAt: q.issuedAt?.toISOString() ?? null,
    updatedAt: q.updatedAt.toISOString(),
  }));
}

export async function getPortalInvoiceDetail(
  clientId: string,
  businessId: string,
  invoiceId: string,
): Promise<PortalInvoiceDetail> {
  const inv = await db.invoice.findFirst({
    where: { id: invoiceId, clientId, businessId, type: "INVOICE" },
    include: {
      lineItems: {
        orderBy: { sortOrder: "asc" },
        select: {
          description: true,
          quantity: true,
          unit: true,
          totalPence: true,
        },
      },
      payments: { select: { amountPence: true } },
    },
  });
  if (!inv) throw new Error("Invoice not found");

  const paidPence = inv.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
  const grandTotal = inv.grandTotalPence !== null ? Number(inv.grandTotalPence) : 0;

  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    title: inv.title,
    status: inv.status,
    type: inv.type,
    grandTotalPence: inv.grandTotalPence !== null ? Number(inv.grandTotalPence) : null,
    issuedAt: inv.issuedAt?.toISOString() ?? null,
    dueAt: inv.dueAt?.toISOString() ?? null,
    paidAt: inv.paidAt?.toISOString() ?? null,
    description: inv.description,
    paymentTerms: inv.paymentTerms,
    lineItems: inv.lineItems.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      totalPence: li.totalPence !== null ? Number(li.totalPence) : null,
    })),
    netSubtotalPence: inv.netSubtotalPence !== null ? Number(inv.netSubtotalPence) : null,
    vatAmountPence: inv.vatAmountPence !== null ? Number(inv.vatAmountPence) : null,
    paidPence,
    outstandingPence: Math.max(grandTotal - paidPence, 0),
  };
}

export async function getPortalInvoices(
  clientId: string,
  businessId: string,
): Promise<PortalInvoiceSummary[]> {
  const invoices = await db.invoice.findMany({
    where: {
      clientId,
      businessId,
      type: "INVOICE",
      status: { notIn: ["DRAFT", "VOID"] },
    },
    orderBy: { issuedAt: "desc" },
    select: {
      id: true,
      invoiceNumber: true,
      title: true,
      status: true,
      type: true,
      grandTotalPence: true,
      issuedAt: true,
      dueAt: true,
      paidAt: true,
    },
  });

  return invoices.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    title: inv.title,
    status: inv.status,
    type: inv.type,
    grandTotalPence: inv.grandTotalPence !== null ? Number(inv.grandTotalPence) : null,
    issuedAt: inv.issuedAt?.toISOString() ?? null,
    dueAt: inv.dueAt?.toISOString() ?? null,
    paidAt: inv.paidAt?.toISOString() ?? null,
  }));
}

export async function getPortalJobs(
  clientId: string,
  businessId: string,
): Promise<PortalJobSummary[]> {
  const events = await db.calendarEvent.findMany({
    where: {
      businessId,
      quotation: { clientId },
    },
    orderBy: { date: "desc" },
    take: 50,
    select: {
      id: true,
      title: true,
      date: true,
      endDate: true,
      status: true,
      location: true,
      notes: true,
      quotation: { select: { quoteNumber: true } },
    },
  });

  return events.map((e) => ({
    id: e.id,
    title: e.title,
    date: e.date.toISOString(),
    endDate: e.endDate?.toISOString() ?? null,
    status: e.status,
    location: e.location,
    notes: e.notes,
    quotationNumber: e.quotation?.quoteNumber ?? null,
  }));
}
