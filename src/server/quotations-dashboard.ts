import "server-only";

import { db } from "@/server/db";
import { requireBusinessId } from "@/server/business-id";
import { toNum } from "@/lib/utils";
import { toISODate } from "@/lib/format";
import type { Prisma } from "@prisma/client";
import { QUOTE_INCLUDE, serializeQuote, type QuoteListOptions } from "@/server/quotations-types";

// Re-export for external consumers
export type { QuoteListOptions } from "@/server/quotations-types";

export async function listQuotations(ownerId: string, opts: QuoteListOptions = {}) {
  const businessId = await requireBusinessId(ownerId);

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
  const businessId = await requireBusinessId(ownerId);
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
      completionDate: q.completionDate ? toISODate(q.completionDate) : null,
    })),
  };
}

/** Accepted quotations available to be turned into an invoice. */
export async function listAcceptedQuotations(ownerId: string) {
  const businessId = await requireBusinessId(ownerId);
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
