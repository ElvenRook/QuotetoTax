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