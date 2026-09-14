import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { parseCsv, CsvParseError, getSampleRows } from "@/lib/import-engine/csv-parser";
import { mapHeaders } from "@/lib/import-engine/header-mapper";
import { validateRows, dedupeInFile } from "@/lib/import-engine/validators";
import { getTemplate, getSynonymMap, getRequiredFields, generateTemplateCsv } from "@/lib/import-engine/templates";
import type { ImportType, ImportPreview, ImportResult } from "@/lib/import-engine/types";

// Type-specific validation schemas
import { supplierImportSchema } from "@/server/import/suppliers";
import { mileageImportSchema } from "@/server/import/mileage";
import { expenseImportSchema } from "@/server/import/expenses";
import { quoteImportSchema } from "@/server/import/quotes";
import { invoiceMinimalSchema, invoiceFullSchema } from "@/server/import/invoices";
import { assetImportSchema } from "@/server/import/assets";
import { certificateImportSchema } from "@/server/import/certificates";
import { calendarImportSchema } from "@/server/import/calendar";
import { purchaseOrderImportSchema } from "@/server/import/purchase-orders";
import { createImportJob, BACKGROUND_JOB_THRESHOLD } from "@/server/import/job-runner";

// ---------------------------------------------------------------------------
// Request body schema
// ---------------------------------------------------------------------------

const importBodySchema = z.object({
  /** Raw CSV text content. */
  csv: z.string().min(1, "CSV content is required"),
  /** Optional user-provided header mapping overrides (header → field name). */
  mapping: z.record(z.string(), z.string().nullable()).optional(),
  /** If true, actually imports the data. Without this, returns a dry-run preview. */
  confirm: z.boolean().optional(),
  /** Invoice import depth: "minimal" (one row per invoice) or "full" (multi-row with line items). */
  depth: z.enum(["minimal", "full"]).optional(),
});

// ---------------------------------------------------------------------------
// Valid import types
// ---------------------------------------------------------------------------

const VALID_TYPES: ImportType[] = [
  "clients",
  "invoices",
  "quotes",
  "suppliers",
  "mileage",
  "expenses",
  "assets",
  "certificates",
  "calendar",
  "purchase-orders",
];

// ---------------------------------------------------------------------------
// POST /api/import/[type]
// ---------------------------------------------------------------------------

/**
 * Generic two-phase import endpoint.
 *
 * Phase 1 (dry-run): Parse CSV → auto-map headers → validate rows → return preview.
 * Phase 2 (confirm): Re-parse CSV → apply mapping → validate → bulk create → return result.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  try {
    const { type: typeParam } = await params;

    if (!VALID_TYPES.includes(typeParam as ImportType)) {
      return jsonError(
        `Unknown import type: "${typeParam}". Valid types: ${VALID_TYPES.join(", ")}`,
        400,
      );
    }
    const type = typeParam as ImportType;

    const orgCtx = await requireOrg();
    const { session, businessId, orgId } = orgCtx;
    authorizeOrg(orgCtx, getPermissionForType(type));

    const limited = rateLimitHeaders(`import:${type}:${getClientIp(req)}`, {
      limit: 30,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const body = await readJson(req);
    const parsed = importBodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request body", 400, parsed.error.flatten().fieldErrors);
    }

    const { csv, mapping: userMapping, confirm, depth } = parsed.data;

    const template = getTemplate(type, depth);
    if (!template) {
      return jsonError(`Import type "${type}" is not yet supported`, 501);
    }

    const synonymMap = getSynonymMap(type);
    const requiredFields = getRequiredFields(type);

    // Parse CSV
    let csvResult;
    try {
      csvResult = parseCsv(csv, {
        maxRows: 5000,
        maxBytes: 2 * 1024 * 1024,
      });
    } catch (e) {
      if (e instanceof CsvParseError) return jsonError(e.message, 400);
      throw e;
    }

    const { headers, rows } = csvResult;
    if (headers.length === 0) {
      return jsonError("No column headers found in the CSV file", 400);
    }

    // Auto-map headers
    const autoMapping = mapHeaders(headers, synonymMap, userMapping);

    // Check required fields are mapped
    const mappedFields = new Set(
      autoMapping.filter((m) => m.field).map((m) => m.field),
    );
    const missingRequired = requiredFields.filter((f) => {
      const synonyms = synonymMap[f] ?? [f];
      return !synonyms.some((s) => mappedFields.has(s));
    });

    if (missingRequired.length > 0) {
      return jsonError(
        `Missing required columns: ${missingRequired.join(", ")}. These columns are required for ${type} import.`,
        400,
      );
    }

    // Get type-specific validation schema
    const schema = getValidationSchema(type, depth);

    // Validate rows
    const validationResult = validateRows({
      rows,
      mapping: autoMapping,
      schema,
      rowOffset: 2,
      maxErrors: 100,
    });

    const sampleRows = getSampleRows(headers, rows, 5);

    if (!confirm) {
      const preview: ImportPreview = {
        headers,
        mapping: autoMapping,
        sampleRows,
        totalRows: rows.length,
        validCount: validationResult.validCount,
        errorCount: validationResult.errorCount,
        errors: validationResult.errors,
      };

      return jsonOk({
        preview: true,
        type,
        ...(depth ? { depth } : {}),
        ...preview,
      });
    }

    // --- CONFIRM: Import the data ---
    if (validationResult.validRows.length === 0) {
      return jsonError("No valid rows to import. Please fix the errors and try again.", 400);
    }

    // Large imports run as background jobs so the client gets a fast 202 response
    // and can poll for real progress instead of the request timing out.
    if (rows.length > BACKGROUND_JOB_THRESHOLD) {
      const job = await createImportJob({
        businessId,
        userId: session.user.id,
        type,
        csvText: csv,
        mappingJson: userMapping ? JSON.stringify(userMapping) : null,
        depth: depth ?? null,
      });

      await writeAudit({
        action: `${type}.import.background`,
        userId: session.user.id,
        businessId,
        metadata: { type, jobId: job.id, totalRows: rows.length },
        ip: getClientIp(req),
      });

      // 202 Accepted — the client should poll GET /api/import/status/[jobId]
      return jsonOk(
        {
          background: true,
          jobId: job.id,
          type,
          totalRows: rows.length,
          message: `Import queued — processing ${rows.length} rows in the background.`,
        },
        202,
      );
    }

    const dedupeKeyFn = getDedupeKeyFn(type);
    const deduped = dedupeInFile(validationResult.validRows, dedupeKeyFn);

    const clientIp = getClientIp(req) ?? "unknown";
    const importResult = await importByType(type, businessId, orgId, deduped.rows, session.user.id, clientIp, depth);

    await writeAudit({
      action: `${type}.import`,
      userId: session.user.id,
      businessId,
      metadata: {
        type,
        depth: depth ?? "default",
        imported: importResult.imported,
        skippedExisting: importResult.skippedExisting,
        skippedInFile: deduped.skippedInFile,
        errorCount: validationResult.errorCount,
      },
      ip: getClientIp(req),
    });

    const result: ImportResult = {
      imported: importResult.imported,
      skippedExisting: importResult.skippedExisting,
      skippedInFile: deduped.skippedInFile,
      errorCount: validationResult.errorCount,
      errors: validationResult.errors,
    };

    return jsonOk({
      done: true,
      type,
      ...result,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// GET /api/import/[type] — return template info
// ---------------------------------------------------------------------------

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  try {
    const { type: typeParam } = await params;
    const depth = req.nextUrl.searchParams.get("depth") ?? undefined;

    if (!VALID_TYPES.includes(typeParam as ImportType)) {
      return jsonError(`Unknown import type: "${typeParam}"`, 400);
    }

    const type = typeParam as ImportType;
    const template = getTemplate(type, depth);

    if (!template) {
      return jsonError(`Import type "${type}" is not yet supported`, 501);
    }

    return jsonOk({
      type,
      name: template.name,
      headers: template.headers,
      requiredFields: template.headers.filter((h) => h.required).map((h) => h.label),
      csv: generateTemplateCsv(type),
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// Type → permission mapping
// ---------------------------------------------------------------------------

function getPermissionForType(type: ImportType): string {
  const permissions: Record<ImportType, string> = {
    clients: "client:create",
    invoices: "invoice:create",
    quotes: "quotation:create",
    suppliers: "supplier:create",
    mileage: "mileage:create",
    expenses: "expense:create",
    assets: "asset:create",
    certificates: "certificate:create",
    calendar: "calendar:create",
    "purchase-orders": "purchaseOrder:create",
  };
  return permissions[type];
}

// ---------------------------------------------------------------------------
// Type → deduplication key function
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

// ---------------------------------------------------------------------------
// Type → validation schema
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
// Type → import handler
// ---------------------------------------------------------------------------

async function importByType(
  type: ImportType,
  businessId: string,
  orgId: string,
  rows: Record<string, string>[],
  userId: string,
  _ip: string,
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
      const result = await importClients(businessId, orgId, clientRows, existingEmails);
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "invoices": {
      const { importInvoices } = await import("@/server/import/invoices");
      const result = await importInvoices(
        businessId,
        orgId,
        userId,
        rows,
        (depth === "full" ? "full" : "minimal") as "minimal" | "full",
      );
      return { imported: result.imported, skippedExisting: result.skippedExisting };
    }

    case "quotes": {
      const { importQuotes } = await import("@/server/import/quotes");
      const result = await importQuotes(businessId, orgId, userId, rows);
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
