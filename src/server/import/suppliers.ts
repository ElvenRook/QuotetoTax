import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const supplierImportSchema = z.object({
  name: z.string().min(1, "Supplier name is required"),
  contact_name: z.string().optional().default(""),
  email: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  address_line_1: z.string().optional().default(""),
  city: z.string().optional().default(""),
  postcode: z.string().optional().default(""),
  vat_number: z.string().optional().default(""),
  website: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type SupplierImportRow = z.infer<typeof supplierImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface SupplierImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import suppliers from validated CSV rows.
 *
 * Deduplication: case-insensitive name match against existing suppliers
 * in the same business.
 */
export async function importSuppliers(
  businessId: string,
  rows: Record<string, string>[],
): Promise<SupplierImportResult> {
  // Load existing supplier names for dedup
  const existing = await db.supplier.findMany({
    where: { businessId },
    select: { name: true },
  });
  const existingNames = new Set(
    existing.map((s) => s.name.trim().toLowerCase()),
  );

  const toCreate: {
    businessId: string;
    name: string;
    contactName: string | null;
    email: string | null;
    phone: string | null;
    addressLine1: string | null;
    city: string | null;
    postcode: string | null;
    vatNumber: string | null;
    website: string | null;
    notes: string | null;
  }[] = [];

  let skippedExisting = 0;
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const parsed = supplierImportSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = parsed.data;
    const nameKey = data.name.trim().toLowerCase();

    // Skip duplicates (case-insensitive)
    if (existingNames.has(nameKey)) {
      skippedExisting++;
      continue;
    }

    // Add to dedup set to catch in-file duplicates too
    existingNames.add(nameKey);

    toCreate.push({
      businessId,
      name: data.name.trim(),
      contactName: data.contact_name?.trim() || null,
      email: data.email?.trim() || null,
      phone: data.phone?.trim() || null,
      addressLine1: data.address_line_1?.trim() || null,
      city: data.city?.trim() || null,
      postcode: data.postcode?.trim() || null,
      vatNumber: data.vat_number?.trim() || null,
      website: data.website?.trim() || null,
      notes: data.notes?.trim() || null,
    });
  }

  if (toCreate.length > 0) {
    await db.supplier.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
