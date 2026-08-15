import { db } from "@/server/db";
import { ApiError } from "@/server/session";
import { getBusinessIdForOwner } from "@/server/businesses";

/**
 * Client DAO — every query is tenant-scoped by businessId, which is derived
 * from the authenticated owner. Another business can never address these rows.
 */

export interface ClientInput {
  name: string;
  companyName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
  emailChaserOptOut?: boolean;
}

async function bus(ownerId: string): Promise<string> {
  const id = await getBusinessIdForOwner(ownerId);
  if (!id) throw new ApiError("No business profile found", 404);
  return id;
}

export interface ClientListOptions {
  q?: string;
  take?: number;
  skip?: number;
}

export async function listClients(ownerId: string, opts: ClientListOptions = {}) {
  const businessId = await bus(ownerId);
  const take = Math.min(opts.take ?? 50, 100);
  const skip = Math.max(opts.skip ?? 0, 0);
  const where = {
    businessId,
    deletedAt: null,
    ...(opts.q
      ? {
          OR: [
            { name: { contains: opts.q } },
            { companyName: { contains: opts.q } },
            { email: { contains: opts.q } },
            { phone: { contains: opts.q } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.client.findMany({
      where,
      orderBy: [{ name: "asc" }],
      take,
      skip,
      select: {
        id: true,
        name: true,
        companyName: true,
        email: true,
        phone: true,
        city: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    db.client.count({ where }),
  ]);
  return { items, total };
}

export async function searchClients(ownerId: string, q: string, take = 10) {
  const businessId = await bus(ownerId);
  const trimmed = q.trim();
  return db.client.findMany({
    where: {
      businessId,
      deletedAt: null,
      ...(trimmed
        ? {
            OR: [
              { name: { contains: trimmed } },
              { companyName: { contains: trimmed } },
              { email: { contains: trimmed } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, name: true, companyName: true, email: true },
  });
}

export async function getClientForOwner(ownerId: string, clientId: string) {
  const businessId = await bus(ownerId);
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
  });
  if (!client) throw new ApiError("Client not found", 404);
  return client;
}

export async function createClient(ownerId: string, data: ClientInput) {
  const businessId = await bus(ownerId);
  return db.client.create({
    data: {
      businessId,
      ...data,
    },
  });
}

export async function updateClient(ownerId: string, clientId: string, data: Partial<ClientInput>) {
  const businessId = await bus(ownerId);
  const existing = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Client not found", 404);
  return db.client.update({
    where: { id: clientId },
    data,
  });
}

export async function softDeleteClient(ownerId: string, clientId: string) {
  const businessId = await bus(ownerId);
  const existing = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Client not found", 404);
  return db.client.update({
    where: { id: clientId },
    data: { deletedAt: new Date() },
  });
}

/** Client plus a summary of their quotations and invoices (incl. outstanding balance). */
export async function getClientForOwnerWithStats(ownerId: string, clientId: string) {
  const businessId = await bus(ownerId);
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
  });
  if (!client) throw new ApiError("Client not found", 404);

  const [invoices, quotations] = await Promise.all([
    db.invoice.findMany({
      where: { businessId, clientId, status: { in: ["SENT", "PARTIAL", "OVERDUE", "PAID"] } },
      orderBy: { dueAt: "asc" },
      select: { id: true, invoiceNumber: true, title: true, status: true, grandTotalPence: true, payments: { select: { amountPence: true } } },
    }),
    db.quotation.findMany({
      where: { businessId, clientId, status: { not: "ARCHIVED" } },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, quoteNumber: true, title: true, status: true, grandTotalPence: true, updatedAt: true },
    }),
  ]);

  const invoiceStats = {
    total: invoices.length,
    paidPence: 0,
    outstandingPence: 0,
    overdueCount: 0,
    items: invoices.map((inv) => {
      const paid = inv.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
      const outstanding = Math.max(Number(inv.grandTotalPence ?? 0) - paid, 0);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        title: inv.title,
        status: inv.status,
        grandTotalPence: inv.grandTotalPence !== null ? Number(inv.grandTotalPence) : 0,
        paidPence: paid,
        outstandingPence: outstanding,
      };
    }),
  };
  for (const item of invoiceStats.items) {
    invoiceStats.paidPence += item.paidPence;
    invoiceStats.outstandingPence += item.outstandingPence;
    if (item.status === "OVERDUE") invoiceStats.overdueCount += 1;
  }

  return {
    ...client,
    quotations: quotations.map((q) => ({ ...q, grandTotalPence: q.grandTotalPence !== null ? Number(q.grandTotalPence) : null })),
    invoices: invoiceStats,
  };
}