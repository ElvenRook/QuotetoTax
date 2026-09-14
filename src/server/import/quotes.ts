import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { validateStatus, QUOTE_STATUSES } from "@/lib/import-engine/validators";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const quoteImportSchema = z.object({
  client_name: z.string().optional().default(""),
  quote_number: z.string().min(1, "Quote number is required"),
  title: z.string().min(1, "Title is required"),
  status: z.string().min(1, "Status is required"),
  issue_date: z.string().min(1, "Issue date is required"),
  total: z.string().optional().default(""),
  accepted_date: z.string().optional().default(""),
  rejected_date: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type QuoteImportRow = z.infer<typeof quoteImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface QuoteImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import historical quotations from validated CSV rows.
 *
 * Creates quotations with `isComputed: false` (historical snapshots).
 * Lifecycle timestamps are set based on status (acceptedAt, rejectedAt, etc.).
 * Deduplication: quote number (case-insensitive).
 */
export async function importQuotes(
  businessId: string,
  organizationId: string,
  userId: string,
  rows: Record<string, string>[],
): Promise<QuoteImportResult> {
  // Load existing quote numbers for dedup
  const existing = await db.quotation.findMany({
    where: { businessId },
    select: { quoteNumber: true },
  });
  const existingNumbers = new Set(
    existing.map((q) => q.quoteNumber.trim().toUpperCase()),
  );

  // Pre-load clients for name → ID mapping
  const clients = await db.client.findMany({
    where: { businessId, deletedAt: null },
    select: { id: true, name: true, companyName: true },
  });
  const clientByName = new Map<string, string>();
  for (const c of clients) {
    if (c.name) clientByName.set(c.name.trim().toLowerCase(), c.id);
    if (c.companyName) clientByName.set(c.companyName.trim().toLowerCase(), c.id);
  }

  const errors: RowError[] = [];
  const toCreate: {
    businessId: string;
    organizationId: string;
    clientId: string | null;
    quoteNumber: string;
    status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "ARCHIVED";
    title: string;
    description: string;
    vatRateBp: number;
    isComputed: boolean;
    paymentTerms: string;
    issuedAt: Date | null;
    sentAt: Date | null;
    acceptedAt: Date | null;
    rejectedAt: Date | null;
    expiredAt: Date | null;
    archivedAt: Date | null;
    createdById: string;
    summary: string | null;
  }[] = [];

  // Load business settings for default VAT rate and payment terms
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { settings: true },
  });
  const settings = biz?.settings;
  const defaultVatRateBp = settings?.vatRateBp ?? 2000;
  const defaultPaymentTerms = settings?.paymentTerms ?? "Payment due within 14 days of the quotation issue date.";

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const validated = quoteImportSchema.safeParse(row);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = validated.data;

    // Validate status
    const status = validateStatus(data.status, QUOTE_STATUSES);
    if (!status) {
      errors.push({
        row: rowNum,
        column: "status",
        message: `"${data.status}" is not a valid status. Must be one of: ${QUOTE_STATUSES.join(", ")}`,
        value: data.status,
      });
      continue;
    }

    // Parse issue date
    const issueDateStr = parseDate(data.issue_date);
    if (!issueDateStr) {
      errors.push({ row: rowNum, column: "issue_date", message: `"${data.issue_date}" is not a valid date`, value: data.issue_date });
      continue;
    }
    const issuedAt = new Date(issueDateStr + "T00:00:00Z");

    // Dedup check
    const quoteNum = data.quote_number.trim().toUpperCase();
    if (existingNumbers.has(quoteNum)) {
      continue;
    }
    existingNumbers.add(quoteNum);

    // Resolve client
    let clientId: string | null = null;
    if (data.client_name) {
      const nameKey = data.client_name.trim().toLowerCase();
      clientId = clientByName.get(nameKey) ?? null;
    }

    // Set lifecycle timestamps based on status
    let acceptedAt: Date | null = null;
    let rejectedAt: Date | null = null;
    let expiredAt: Date | null = null;
    let archivedAt: Date | null = null;
    let sentAt: Date | null = null;

    if (status === "ACCEPTED" && data.accepted_date) {
      const d = parseDate(data.accepted_date);
      acceptedAt = d ? new Date(d + "T00:00:00Z") : issuedAt;
    }
    if (status === "REJECTED" && data.rejected_date) {
      const d = parseDate(data.rejected_date);
      rejectedAt = d ? new Date(d + "T00:00:00Z") : issuedAt;
    }
    if (status === "EXPIRED") expiredAt = issuedAt;
    if (status === "ARCHIVED") archivedAt = issuedAt;
    if (["SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"].includes(status)) {
      sentAt = issuedAt;
    }

    toCreate.push({
      businessId,
      organizationId,
      clientId,
      quoteNumber: quoteNum,
      status: status as "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "ARCHIVED",
      title: data.title.trim(),
      description: data.notes?.trim() || "",
      vatRateBp: defaultVatRateBp,
      isComputed: false, // Historical snapshot — never recalculated
      paymentTerms: defaultPaymentTerms,
      issuedAt,
      sentAt,
      acceptedAt,
      rejectedAt,
      expiredAt,
      archivedAt,
      createdById: userId,
      summary: null,
    });
  }

  if (toCreate.length > 0) {
    await db.quotation.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting: 0,
    errors,
  };
}
