import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Supplier — CRUD operations
// ---------------------------------------------------------------------------

export interface SupplierDto {
  id: string;
  businessId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  website: string | null;
  vatNumber: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSupplierInput {
  name: string;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
  website?: string | null;
  vatNumber?: string | null;
  notes?: string | null;
}

export type UpdateSupplierInput = Partial<CreateSupplierInput>;

function serializeSupplier(row: {
  id: string;
  businessId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  website: string | null;
  vatNumber: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): SupplierDto {
  return {
    id: row.id,
    businessId: row.businessId,
    name: row.name,
    contactName: row.contactName,
    email: row.email,
    phone: row.phone,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    county: row.county,
    postcode: row.postcode,
    website: row.website,
    vatNumber: row.vatNumber,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** List all suppliers for a business. */
export async function listSuppliers(businessId: string): Promise<SupplierDto[]> {
  const rows = await db.supplier.findMany({
    where: { businessId },
    orderBy: { name: "asc" },
  });
  return rows.map(serializeSupplier);
}

/** Get a single supplier by ID, scoped to business. */
export async function getSupplier(businessId: string, id: string): Promise<SupplierDto | null> {
  const row = await db.supplier.findFirst({ where: { id, businessId } });
  if (!row) return null;
  return serializeSupplier(row);
}

/** Create a new supplier. */
export async function createSupplier(
  businessId: string,
  input: CreateSupplierInput,
): Promise<SupplierDto> {
  if (!input.name?.trim()) {
    throw new ApiError("Supplier name is required", 400);
  }

  const row = await db.supplier.create({
    data: {
      businessId,
      name: input.name.trim(),
      contactName: input.contactName?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      addressLine1: input.addressLine1?.trim() || null,
      addressLine2: input.addressLine2?.trim() || null,
      city: input.city?.trim() || null,
      county: input.county?.trim() || null,
      postcode: input.postcode?.trim() || null,
      website: input.website?.trim() || null,
      vatNumber: input.vatNumber?.trim() || null,
      notes: input.notes?.trim() || null,
    },
  });

  log("info", "supplier.created", { supplierId: row.id, businessId, name: row.name });
  return serializeSupplier(row);
}

/** Update an existing supplier. */
export async function updateSupplier(
  businessId: string,
  id: string,
  input: UpdateSupplierInput,
): Promise<SupplierDto> {
  const existing = await db.supplier.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Supplier not found", 404);

  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name.trim();
  if (input.contactName !== undefined) data.contactName = input.contactName?.trim() || null;
  if (input.email !== undefined) data.email = input.email?.trim() || null;
  if (input.phone !== undefined) data.phone = input.phone?.trim() || null;
  if (input.addressLine1 !== undefined) data.addressLine1 = input.addressLine1?.trim() || null;
  if (input.addressLine2 !== undefined) data.addressLine2 = input.addressLine2?.trim() || null;
  if (input.city !== undefined) data.city = input.city?.trim() || null;
  if (input.county !== undefined) data.county = input.county?.trim() || null;
  if (input.postcode !== undefined) data.postcode = input.postcode?.trim() || null;
  if (input.website !== undefined) data.website = input.website?.trim() || null;
  if (input.vatNumber !== undefined) data.vatNumber = input.vatNumber?.trim() || null;
  if (input.notes !== undefined) data.notes = input.notes?.trim() || null;

  if (Object.keys(data).length === 0) return serializeSupplier(existing);

  const row = await db.supplier.update({ where: { id }, data });
  return serializeSupplier(row);
}

/** Delete a supplier (soft-check: rejects if POs exist). */
export async function deleteSupplier(businessId: string, id: string): Promise<void> {
  const existing = await db.supplier.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Supplier not found", 404);

  // Check for linked POs
  const poCount = await db.purchaseOrder.count({ where: { supplierId: id } });
  if (poCount > 0) {
    throw new ApiError(`Cannot delete supplier with ${poCount} purchase order(s). Remove or reassign them first.`, 409);
  }

  await db.supplier.delete({ where: { id } });
  log("info", "supplier.deleted", { supplierId: id, businessId });
}
