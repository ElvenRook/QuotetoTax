import "server-only";

import { db } from "@/server/db";
import { toNum } from "@/lib/utils";
import { toISODate } from "@/lib/format";
import { quotationTeamWhere } from "@/lib/team-scope";
import type { Prisma } from "@prisma/client";
import { QUOTE_INCLUDE, serializeQuote, type QuoteListOptions } from "@/server/quotations-types";

// Re-export for external consumers
export type { QuoteListOptions } from "@/server/quotations-types";

/** Per-user metrics data. */
export interface UserMetricsDto {
  quotationsCreated: number;
  quotationsAccepted: number;
  quotationsValueCreatedPence: number;
  quotationsValueAcceptedPence: number;
  invoicesCreated: number;
  invoicesValueCreatedPence: number;
  paymentsRecorded: number;
  paymentsValuePence: number;
  aiGenerations: number;
  recentActivityCount: number;
  recentQuotations: Array<{ id: string; quoteNumber: string; title: string; status: string; grandTotalPence: number | null; createdAt: string }>;
}

export async function listQuotations(businessId: string, opts: QuoteListOptions = {}) {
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
    ...(opts.createdById ? { createdById: opts.createdById } : {}),
    ...(opts.assignedToId ? { assignedToId: opts.assignedToId } : {}),
    ...quotationTeamWhere(opts.teamId),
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

export async function getDashboardStats(ownerId: string, businessId: string) {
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
    // Exclude quotations that already have a job — those should be invoiced from the job.
    db.quotation.findMany({
      where: {
        businessId,
        status: "ACCEPTED",
        completionDate: { lt: new Date() },
        invoices: { none: {} },
        jobCosting: { is: null },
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
      completionDate: q.completionDate ? toISODate(q.completionDate) : null,
    })),
  };
}

/** Accepted quotations available to be turned into an invoice.
 *  Excludes quotations that already have a job — those should be invoiced from the job. */
export async function listAcceptedQuotations(businessId: string) {
  const rows = await db.quotation.findMany({
    where: { businessId, status: "ACCEPTED", jobCosting: { is: null } },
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

/** Per-user personal performance metrics. */
export async function getUserMetrics(userId: string, businessId: string): Promise<UserMetricsDto> {
  const [quotationsCreated, quotationsAccepted, invoicesCreated, paymentsRecorded, aiGenerations, recentActivity, recentQuotations] = await Promise.all([
    db.quotation.count({ where: { businessId, createdById: userId } }),
    db.quotation.count({ where: { businessId, createdById: userId, status: "ACCEPTED" } }),
    db.invoice.count({ where: { businessId, createdById: userId } }),
    db.invoicePayment.count({ where: { invoice: { businessId }, recordedById: userId } }),
    db.aiGeneration.count({ where: { businessId, userId } }),
    db.auditEvent.count({
      where: { businessId, userId, createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    db.quotation.findMany({
      where: { businessId, createdById: userId },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, quoteNumber: true, title: true, status: true, grandTotalPence: true, createdAt: true },
    }),
  ]);

  const [valueCreated, valueAccepted] = await Promise.all([
    db.quotation.aggregate({
      where: { businessId, createdById: userId, grandTotalPence: { not: null } },
      _sum: { grandTotalPence: true },
    }),
    db.quotation.aggregate({
      where: { businessId, createdById: userId, status: "ACCEPTED", grandTotalPence: { not: null } },
      _sum: { grandTotalPence: true },
    }),
  ]);

  const paymentsValue = paymentsRecorded > 0
    ? (await db.invoicePayment.aggregate({
      where: { invoice: { businessId }, recordedById: userId },
      _sum: { amountPence: true },
    }))._sum.amountPence
    : null;

  return {
    quotationsCreated,
    quotationsAccepted,
    quotationsValueCreatedPence: toNum(valueCreated._sum.grandTotalPence) ?? 0,
    quotationsValueAcceptedPence: toNum(valueAccepted._sum.grandTotalPence) ?? 0,
    invoicesCreated,
    invoicesValueCreatedPence: 0,
    paymentsRecorded,
    paymentsValuePence: toNum(paymentsValue) ?? 0,
    aiGenerations,
    recentActivityCount: recentActivity,
    recentQuotations: recentQuotations.map((q) => ({
      ...q,
      grandTotalPence: toNum(q.grandTotalPence) ?? 0,
      createdAt: q.createdAt.toISOString(),
    })),
  };
}

/** Per-user invoice totals. */
export async function getInvoiceUserMetrics(userId: string, businessId: string): Promise<{ valueCreatedPence: number }> {
  const { _sum } = await db.invoice.aggregate({
    where: { businessId, createdById: userId, grandTotalPence: { not: null } },
    _sum: { grandTotalPence: true },
  });
  return { valueCreatedPence: toNum(_sum.grandTotalPence) ?? 0 };
}
