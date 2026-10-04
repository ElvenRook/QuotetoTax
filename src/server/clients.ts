import "server-only";

import { db } from "@/server/db";
import { Prisma } from "@prisma/client";
import { ApiError } from "@/server/errors";
import { dedupeInFile } from "@/lib/csv-clients";
import { dispatchWebhookEvent } from "@/server/webhooks";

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
  mobile?: string | null;
  email?: string | null;
  website?: string | null;
  vatNumber?: string | null;
  notes?: string | null;
  emailChaserOptOut?: boolean;
  smsChaserOptOut?: boolean;
  /** Custom field values keyed by ClientCustomField id; null clears (update only). */
  customValues?: Record<string, string> | null;
}

export interface ClientListOptions {
  q?: string;
  take?: number;
  skip?: number;
  /** Filter by team assignment. null = "All Teams" (no filter). */
  teamId?: string | null;
}

export async function listClients(businessId: string, opts: ClientListOptions = {}) {
  const take = Math.min(opts.take ?? 50, 100);
  const skip = Math.max(opts.skip ?? 0, 0);
  const where = {
    businessId,
    deletedAt: null,
    ...(opts.teamId
      ? { clientTeams: { some: { teamId: opts.teamId } } }
      : {}),
    ...(opts.q
      ? {
          OR: [
            { name: { contains: opts.q } },
            { companyName: { contains: opts.q } },
            { email: { contains: opts.q } },
            { phone: { contains: opts.q } },
            { mobile: { contains: opts.q } },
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
        addressLine1: true,
        addressLine2: true,
        county: true,
        postcode: true,
        createdAt: true,
        updatedAt: true,
        clientTeams: {
          select: { teamId: true },
        },
      },
    }),
    db.client.count({ where }),
  ]);
  return { items, total };
}

export async function getClientForOwner(businessId: string, clientId: string) {
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
  });
  if (!client) throw new ApiError("Client not found", 404);
  return client;
}

export async function createClient(businessId: string, orgId: string, data: ClientInput) {
  const { customValues, ...rest } = data;
  const client = await db.client.create({
    data: {
      businessId,
      organizationId: orgId,
      ...rest,
      email: rest.email ? rest.email.trim().toLowerCase() : rest.email,
      ...(customValues && Object.keys(customValues).length > 0 ? { customValues } : {}),
    },
  });
  dispatchWebhookEvent(businessId, "client.created", client.id).catch(() => {});
  return client;
}

export async function updateClient(businessId: string, clientId: string, data: Partial<ClientInput>) {
  const existing = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Client not found", 404);
  const payload: Prisma.ClientUpdateInput = { ...(data as Prisma.ClientUpdateInput) };
  if ("email" in data && typeof data.email === "string" && data.email) {
    payload.email = data.email.trim().toLowerCase();
  }
  if ("customValues" in data) {
    // An empty map means "clear all values" — persist as null, never stale data.
    payload.customValues =
      data.customValues && Object.keys(data.customValues).length > 0 ? data.customValues : Prisma.JsonNull;
  }
  const updated = await db.client.update({
    where: { id: clientId },
    data: payload,
  });
  dispatchWebhookEvent(businessId, "client.updated", clientId).catch(() => {});
  return updated;
}

export async function softDeleteClient(businessId: string, clientId: string) {
  const existing = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!existing) throw new ApiError("Client not found", 404);
  const result = await db.client.update({
    where: { id: clientId },
    data: { deletedAt: new Date() },
  });
  dispatchWebhookEvent(businessId, "client.deleted", clientId).catch(() => {});
  return result;
}

// ---------------------------------------------------------------------------
// Business-defined custom client fields
// ---------------------------------------------------------------------------

export const CUSTOM_FIELD_TYPES = ["TEXT", "LINK", "PHONE", "DATE"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export async function listCustomFields(businessId: string) {
  return db.clientCustomField.findMany({
    where: { businessId },
    orderBy: [{ name: "asc" }],
  });
}

function normaliseFieldName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Find an existing custom field by case/whitespace-insensitive name. */
export async function findCustomFieldByName(businessId: string, name: string) {
  const target = normaliseFieldName(name);
  const fields = await db.clientCustomField.findMany({ where: { businessId }, select: { id: true, name: true } });
  return fields.find((f) => normaliseFieldName(f.name) === target) ?? null;
}

export async function createCustomField(businessId: string, name: string, type: CustomFieldType) {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) throw new ApiError("Field name is required", 400);
  const existing = await findCustomFieldByName(businessId, trimmed);
  if (existing) throw new ApiError("A field with that name already exists", 409);
  try {
    return await db.clientCustomField.create({ data: { businessId, name: trimmed, type } });
  } catch (e) {
    // A concurrent create won the race for the same name.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new ApiError("A field with that name already exists", 409);
    }
    throw e;
  }
}

/** Create a custom field, reusing an existing one with the same name. Used by import. */
export async function findOrCreateCustomField(businessId: string, name: string, type: CustomFieldType) {
  const existing = await findCustomFieldByName(businessId, name);
  if (existing) return existing;
  try {
    return await createCustomField(businessId, name, type);
  } catch (e) {
    // A parallel import (or the API) created it first — reuse it.
    if (e instanceof ApiError && e.status === 409) {
      const now = await findCustomFieldByName(businessId, name);
      if (now) return now;
    }
    throw e;
  }
}

/** Delete a custom field and strip its values from every client in the business. */
export async function deleteCustomField(businessId: string, fieldId: string) {
  const field = await db.clientCustomField.findFirst({ where: { id: fieldId, businessId } });
  if (!field) throw new ApiError("Custom field not found", 404);

  const clients = await db.client.findMany({
    where: { businessId, customValues: { not: Prisma.JsonNull } },
    select: { id: true, customValues: true },
  });
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const c of clients) {
    const values = (c.customValues as Record<string, unknown> | null) ?? {};
    if (!(fieldId in values)) continue;
    const next = { ...values };
    delete next[fieldId];
    ops.push(
      db.client.update({
        where: { id: c.id },
        data: { customValues: Object.keys(next).length > 0 ? (next as Prisma.InputJsonValue) : Prisma.JsonNull },
      }),
    );
  }
  ops.push(db.clientCustomField.delete({ where: { id: fieldId } }));
  await db.$transaction(ops);
  return field;
}

/** Normalised emails of every live client in this business (dedupe lookup for imports). */
export async function clientEmailsForBusiness(businessId: string): Promise<Set<string>> {
  const clients = await db.client.findMany({
    where: { businessId, deletedAt: null, email: { not: null } },
    select: { email: true },
  });
  return new Set(clients.map((c) => (c.email ?? "").trim().toLowerCase()));
}

/**
 * Bulk-create validated client rows. Dedupes within the file and against the
 * existing business's emails (case/whitespace-insensitive); duplicate rows are
 * skipped and reported, never overwritten. Rows without an email are never
 * deduped. All rows are stamped with the caller's own businessId.
 */
export async function importClients(
  businessId: string,
  orgId: string,
  rows: ClientInput[],
  existingEmails: Set<string>,
): Promise<{ imported: number; skippedExisting: number; skippedInFile: number }> {
  const { rows: unique, skippedInFile } = dedupeInFile(rows);
  const fresh = unique.filter((r) => {
    const key = r.email?.trim().toLowerCase();
    return !key || !existingEmails.has(key);
  });
  const skippedExisting = unique.length - fresh.length;
  if (fresh.length === 0) return { imported: 0, skippedExisting, skippedInFile: skippedInFile.length };
  const created = await db.client.createMany({
    data: fresh.map((r) => {
      const { customValues, ...rest } = r;
      return {
        businessId,
        organizationId: orgId,
        ...rest,
        email: rest.email ? rest.email.trim().toLowerCase() : rest.email,
        ...(customValues && Object.keys(customValues).length > 0 ? { customValues } : {}),
      };
    }),
  });
  return { imported: created.count, skippedExisting, skippedInFile: skippedInFile.length };
}

/** Client plus a summary of their quotations and invoices (incl. outstanding balance). */
export async function getClientForOwnerWithStats(businessId: string, clientId: string) {
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    include: { clientTeams: { select: { teamId: true } } },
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

// ---------------------------------------------------------------------------
// Client ↔ Team assignment
// ---------------------------------------------------------------------------

/**
 * Assign a client to a team. Idempotent — re-assigning is a no-op.
 * Validates that both client and team belong to the same organization.
 */
export async function assignClientToTeam(
  businessId: string,
  organizationId: string,
  clientId: string,
  teamId: string,
): Promise<void> {
  // Validate client belongs to this business
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw new ApiError("Client not found", 404);

  // Validate team belongs to this organization
  const team = await db.team.findFirst({
    where: { id: teamId, organizationId },
    select: { id: true },
  });
  if (!team) throw new ApiError("Team not found in this organization", 404);

  await db.clientTeam.upsert({
    where: { clientId_teamId: { clientId, teamId } },
    create: { clientId, teamId },
    update: {},
  });
}

/**
 * Remove a client from a team. No-op if not assigned.
 */
export async function removeClientFromTeam(
  businessId: string,
  clientId: string,
  teamId: string,
): Promise<void> {
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw new ApiError("Client not found", 404);

  await db.clientTeam.deleteMany({
    where: { clientId, teamId },
  });
}

/**
 * Replace a client's team assignments atomically.
 * Pass an empty array to clear all assignments.
 */
export async function setClientTeams(
  businessId: string,
  organizationId: string,
  clientId: string,
  teamIds: string[],
): Promise<void> {
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    select: { id: true },
  });
  if (!client) throw new ApiError("Client not found", 404);

  // Validate all teams belong to this organization
  if (teamIds.length > 0) {
    const validTeams = await db.team.findMany({
      where: { id: { in: teamIds }, organizationId },
      select: { id: true },
    });
    if (validTeams.length !== teamIds.length) {
      throw new ApiError("One or more teams not found in this organization", 400);
    }
  }

  await db.$transaction([
    db.clientTeam.deleteMany({ where: { clientId } }),
    ...teamIds.map((teamId) =>
      db.clientTeam.create({ data: { clientId, teamId } }),
    ),
  ]);
}

/**
 * Get team IDs assigned to a client.
 */
export async function getClientTeamIds(clientId: string): Promise<string[]> {
  const assignments = await db.clientTeam.findMany({
    where: { clientId },
    select: { teamId: true },
  });
  return assignments.map((a) => a.teamId);
}