import "server-only";

import { db } from "@/server/db";
import { log } from "@/lib/log";
import { parseCsv, CsvParseError } from "@/lib/import-engine/csv-parser";
import { mapHeaders } from "@/lib/import-engine/header-mapper";
import { validateRows, dedupeInFile } from "@/lib/import-engine/validators";
import { getSynonymMap } from "@/lib/import-engine/templates";
import type { ImportType } from "@/lib/import-engine/types";
import { z } from "zod";
import { supplierImportSchema } from "@/server/import/suppliers";
import { mileageImportSchema } from "@/server/import/mileage";
import { expenseImportSchema } from "@/server/import/expenses";
import { quoteImportSchema } from "@/server/import/quotes";
import { invoiceMinimalSchema, invoiceFullSchema } from "@/server/import/invoices";
import { assetImportSchema } from "@/server/import/assets";
import { certificateImportSchema } from "@/server/import/certificates";
import { calendarImportSchema } from "@/server/import/calendar";
import { purchaseOrderImportSchema } from "@/server/import/purchase-orders";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Rows per processing chunk. Keeps each DB update fast. */
const CHUNK_SIZE = 500;

/** Maximum errors to persist in the job record (JSON column). */
const MAX_STORED_ERRORS = 500;

/** Threshold above which imports run as background jobs. */
export const BACKGROUND_JOB_THRESHOLD = 1_000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type JobStatus = "pending" | "processing" | "completed" | "failed";

export interface ImportJobRecord {
  id: string;
  businessId: string;
  userId: string;
  type: string;
  status: JobStatus;
  csvText: string;
  mappingJson: string | null;
  depth: string | null;
  totalRows: number;
  processedRows: number;
  importedCount: number;
  skippedExistingCount: number;
  skippedInFileCount: number;
  errorCount: number;
  errorsJson: string | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Cast Prisma's loose `string` status to our narrow union type. */
function toJobStatus(raw: string): JobStatus {
  if (raw === "pending" || raw === "processing" || raw === "completed" || raw === "failed") return raw;
  return "pending";
}

// ---------------------------------------------------------------------------
// Create a job record (called from the API route)
// ---------------------------------------------------------------------------

/**
 * Persist a new import job in PENDING state and kick off background processing.
 * Returns the job record so the client can poll for progress.
 */
export async function createImportJob(opts: {
  businessId: string;
  userId: string;
  type: ImportType;
  csvText: string;
  mappingJson?: string | null;
  depth?: string | null;
}): Promise<ImportJobRecord> {
  const job = await db.importJob.create({
    data: {
      businessId: opts.businessId,
      userId: opts.userId,
      type: opts.type,
      status: "pending",
      csvText: opts.csvText,
      mappingJson: opts.mappingJson ?? null,
      depth: opts.depth ?? null,
    },
  });

  // Fire-and-forget: process the job in the background.
  // We intentionally do NOT await — the API route returns 202 immediately.
  processJob(job.id).catch((err) => {
    log("error", "import-job:fatal", { jobId: job.id, error: String(err) });
  });

  return { ...job, status: toJobStatus(job.status) };
}

// ---------------------------------------------------------------------------
// Get job status (for the polling endpoint)
// ---------------------------------------------------------------------------

export async function getImportJob(jobId: string): Promise<ImportJobRecord | null> {
  const job = await db.importJob.findUnique({ where: { id: jobId } });
  if (!job) return null;
  return { ...job, status: toJobStatus(job.status) };
}

// ---------------------------------------------------------------------------
// Core processing pipeline
// ---------------------------------------------------------------- */

async function processJob(jobId: string): Promise<void> {
  const job = await db.importJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (job.status !== "pending") return; // already processed or failed

  // Mark as processing
  await db.importJob.update({
    where: { id: jobId },
    data: { status: "processing", updatedAt: new Date() },
  });

  try {
    const type = job.type as ImportType;
    const depth = job.depth ?? undefined;

    // 1. Parse CSV
    let csvResult;
    try {
      csvResult = parseCsv(job.csvText, {
        maxRows: 10_000,
        maxBytes: 5 * 1024 * 1024,
      });
    } catch (e) {
      const msg = e instanceof CsvParseError ? e.message : "Failed to parse CSV";
      await failJob(jobId, msg);
      return;
    }

    const { headers, rows } = csvResult;
    if (headers.length === 0) {
      await failJob(jobId, "No column headers found in the CSV file");
      return;
    }

    // Update total rows
    await db.importJob.update({
      where: { id: jobId },
      data: { totalRows: rows.length, updatedAt: new Date() },
    });

    // 2. Map headers
    const synonymMap = getSynonymMap(type);
    const userMapping = job.mappingJson ? JSON.parse(job.mappingJson) as Record<string, string | null> : undefined;
    const autoMapping = mapHeaders(headers, synonymMap, userMapping);

    // 3. Validate rows
    const schema = getValidationSchema(type, depth);
    const validationResult = validateRows({
      rows,
      mapping: autoMapping,
      schema,
      rowOffset: 2,
      maxErrors: MAX_STORED_ERRORS,
    });

    // 4. Deduplicate in-file
    const dedupeKeyFn = getDedupeKeyFn(type);
    const deduped = dedupeInFile(validationResult.validRows, dedupeKeyFn);

    // Update counts before chunk processing
    await db.importJob.update({
      where: { id: jobId },
      data: {
        skippedInFileCount: deduped.skippedInFile,
        errorCount: validationResult.errorCount,
        errorsJson: validationResult.errors.length > 0
          ? JSON.stringify(validationResult.errors.slice(0, MAX_STORED_ERRORS))
          : null,
        updatedAt: new Date(),
      },
    });

    if (deduped.rows.length === 0) {
      await db.importJob.update({
        where: { id: jobId },
        data: {
          status: "completed",
          processedRows: rows.length,
          updatedAt: new Date(),
        },
      });
      return;
    }

    // 5. Process in chunks
    const totalToProcess = deduped.rows.length;
    let processed = 0;
    let imported = 0;
    let skippedExisting = 0;

    for (let i = 0; i < totalToProcess; i += CHUNK_SIZE) {
      const chunk = deduped.rows.slice(i, i + CHUNK_SIZE);

      const chunkResult = await importByType(
        type,
        job.businessId,
        chunk,
        job.userId,
        depth,
      );

      imported += chunkResult.imported;
      skippedExisting += chunkResult.skippedExisting;
      processed += chunk.length;

      // Update progress
      await db.importJob.update({
        where: { id: jobId },
        data: {
          processedRows: processed,
          importedCount: imported,
          skippedExistingCount: skippedExisting,
          updatedAt: new Date(),
        },
      });
    }

    // 6. Mark completed
    await db.importJob.update({
      where: { id: jobId },
      data: {
        status: "completed",
        processedRows: rows.length,
        importedCount: imported,
        skippedExistingCount: skippedExisting,
        updatedAt: new Date(),
      },
    });

    log("info", "import-job:completed", {
      jobId,
      type,
      imported,
      skippedExisting,
      skippedInFile: deduped.skippedInFile,
      errorCount: validationResult.errorCount,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error during import";
    await failJob(jobId, msg);
  }
}

async function failJob(jobId: string, message: string): Promise<void> {
  await db.importJob.update({
    where: { id: jobId },
    data: {
      status: "failed",
      errorMessage: message,
      updatedAt: new Date(),
    },
  });
  log("error", "import-job:failed", { jobId, error: message });
}

// ---------------------------------------------------------------------------
// Type → import handler (mirrors the API route's importByType)
// ---------------------------------------------------------------------------

async function importByType(
  type: ImportType,
  businessId: string,
  rows: Record<string, string>[],
  userId: string,
  depth?: string,
): Promise<{ imported: number; skippedExisting: number }> {
  switch (type) {
    case "clients": {
      const { importClients, clientEmailsForBusiness } = await import("@/server/clients");
      const existingEmails = await clientEmailsForBusiness(businessId);
      const clientRows = rows.map((r) => ({
        name: r.name ?? "",
        companyName: r.company_name ?? undefined,
        email: r.email ?? undefined,
        phone: r.phone ?? undefined,
        mobile: r.mobile ?? undefined,
        website: r.website ?? undefined,
        vatNumber: r.vat_number ?? undefined,
        addressLine1: r.address_line_1 ?? undefined,
        addressLine2: r.address_line_2 ?? undefined,
        city: r.city ?? undefined,
        county: r.county ?? undefined,
        postcode: r.postcode ?? undefined,
        notes: r.notes ?? undefined,
      }));
      const result = await importClients(businessId, "", clientRows, existingEmails);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "invoices": {
      const { importInvoices } = await import("@/server/import/invoices");
      const result = await importInvoices(
        businessId,
        "",
        userId,
        rows,
        (depth === "full" ? "full" : "minimal") as "minimal" | "full",
      );
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "quotes": {
      const { importQuotes } = await import("@/server/import/quotes");
      const result = await importQuotes(businessId, "", userId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "suppliers": {
      const { importSuppliers } = await import("@/server/import/suppliers");
      const result = await importSuppliers(businessId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "mileage": {
      const { importMileage } = await import("@/server/import/mileage");
      const result = await importMileage(businessId, userId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "expenses": {
      const { importExpenses } = await import("@/server/import/expenses");
      const result = await importExpenses(businessId, userId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "assets": {
      const { importAssets } = await import("@/server/import/assets");
      const result = await importAssets(businessId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "certificates": {
      const { importCertificates } = await import("@/server/import/certificates");
      const result = await importCertificates(businessId, userId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "calendar": {
      const { importCalendarEvents } = await import("@/server/import/calendar");
      const result = await importCalendarEvents(businessId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "purchase-orders": {
      const { importPurchaseOrders } = await import("@/server/import/purchase-orders");
      const result = await importPurchaseOrders(businessId, rows);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    default:
      throw new Error(`Import for "${type}" is not yet implemented.`);
  }
}

// ---------------------------------------------------------------------------
// Validation schema selector (mirrors the API route)
// ---------------------------------------------------------------------------

function getValidationSchema(type: ImportType, depth?: string): z.ZodType {
  switch (type) {
    case "invoices":
      return depth === "full" ? invoiceFullSchema : invoiceMinimalSchema;
    case "quotes":
      return quoteImportSchema;
    case "suppliers":
      return supplierImportSchema;
    case "mileage":
      return mileageImportSchema;
    case "expenses":
      return expenseImportSchema;
    case "assets":
      return assetImportSchema;
    case "certificates":
      return certificateImportSchema;
    case "calendar":
      return calendarImportSchema;
    case "purchase-orders":
      return purchaseOrderImportSchema;
    default:
      // Clients uses its own schema in the handler
      return z.record(z.string(), z.string());
  }
}

// ---------------------------------------------------------------------------
// Deduplication key functions (mirrors the API route)
// ---------------------------------------------------------------------------

function getDedupeKeyFn(type: ImportType): (row: Record<string, string>) => string | null {
  const keyFns: Record<ImportType, (row: Record<string, string>) => string | null> = {
    clients: (row) => row.email?.trim().toLowerCase() || null,
    invoices: (row) => row.invoice_number?.trim().toUpperCase() || null,
    quotes: (row) => row.quote_number?.trim().toUpperCase() || null,
    suppliers: (row) => row.name?.trim().toLowerCase() || null,
    mileage: (row) => {
      const parts = [row.date, row.from, row.to, row.distance_miles];
      return parts.every(Boolean) ? parts.join("|").toLowerCase() : null;
    },
    expenses: (row) => {
      const parts = [row.date, row.description, row.amount];
      return parts.every(Boolean) ? parts.join("|").toLowerCase() : null;
    },
    assets: (row) => {
      const parts = [row.name, row.purchase_date];
      return parts.every(Boolean) ? parts.join("|").toLowerCase() : null;
    },
    certificates: (row) => row.certificate_number?.trim().toUpperCase() || null,
    calendar: (row) => {
      const parts = [row.title, row.date];
      return parts.every(Boolean) ? parts.join("|").toLowerCase() : null;
    },
    "purchase-orders": (row) => row.po_number?.trim().toUpperCase() || null,
  };
  return keyFns[type];
}
