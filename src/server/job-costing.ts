import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { dispatchWebhookEvent } from "@/server/webhooks";
import { computeInvoiceTotals } from "@/lib/calc/invoice";
import { recordJobActivity } from "@/server/job-tasks";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface JobCostEntryDto {
  id: string;
  jobId: string;
  type: string;
  description: string;
  amountPence: number;
  date: string;
  category: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobCostingDto {
  id: string;
  businessId: string;
  quotationId: string;
  invoiceId: string | null;
  title: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  quotationNumber: string;
  clientName: string | null;
  totalCostsPence: number;
  invoiceTotalPence: number | null;
  profitPence: number | null;
  profitMarginBp: number | null;
  costEntries: JobCostEntryDto[];
}

export interface JobSummary {
  totalJobs: number;
  totalRevenuePence: number;
  totalCostsPence: number;
  avgMarginBp: number;
  byStatus: Record<string, number>;
}

export interface CostSummary {
  costByType: Record<string, number>;
  totalPence: number;
}

// ---------------------------------------------------------------------------
// Cost entry types
// ---------------------------------------------------------------------------

const VALID_COST_TYPES = new Set([
  "LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER",
]);

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function serializeCostEntry(e: {
  id: string;
  jobId: string;
  type: string;
  description: string;
  amountPence: bigint;
  date: Date;
  category: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}): JobCostEntryDto {
  return {
    id: e.id,
    jobId: e.jobId,
    type: e.type,
    description: e.description,
    amountPence: Number(e.amountPence),
    date: e.date.toISOString(),
    category: e.category,
    notes: e.notes,
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

function serializeJob(j: {
  id: string;
  businessId: string;
  quotationId: string;
  invoiceId: string | null;
  title: string;
  status: string;
  startedAt: Date;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  quotation: { quoteNumber: string; client: { name: string } | null };
  costEntries: Array<{
    id: string;
    jobId: string;
    type: string;
    description: string;
    amountPence: bigint;
    date: Date;
    category: string | null;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  invoice: { grandTotalPence: bigint | null } | null;
}): JobCostingDto {
  const totalCostsPence = j.costEntries.reduce((s, e) => s + Number(e.amountPence), 0);
  const invoiceTotalPence = j.invoice ? Number(j.invoice.grandTotalPence ?? 0) : null;
  const profitPence = invoiceTotalPence !== null ? invoiceTotalPence - totalCostsPence : null;
  const profitMarginBp =
    profitPence !== null && invoiceTotalPence! > 0
      ? Math.round((profitPence / invoiceTotalPence!) * 10_000)
      : null;

  return {
    id: j.id,
    businessId: j.businessId,
    quotationId: j.quotationId,
    invoiceId: j.invoiceId,
    title: j.title,
    status: j.status,
    startedAt: j.startedAt.toISOString(),
    completedAt: j.completedAt?.toISOString() ?? null,
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
    quotationNumber: j.quotation.quoteNumber,
    clientName: j.quotation.client?.name ?? null,
    totalCostsPence,
    invoiceTotalPence,
    profitPence,
    profitMarginBp,
    costEntries: j.costEntries.map(serializeCostEntry),
  };
}

// ---------------------------------------------------------------------------
// DAO — tenant-scoped by businessId (resolved from ownerId)
// ---------------------------------------------------------------------------

const JOB_INCLUDE = {
  quotation: {
    select: { quoteNumber: true, client: { select: { name: true } } },
  },
  costEntries: true,
  invoice: { select: { grandTotalPence: true } },
};

export async function createJobCosting(
  ownerId: string,
  businessId: string,
  quotationId: string,
): Promise<JobCostingDto> {

  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId },
    select: { id: true, title: true, status: true, quoteNumber: true, startDate: true },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  if (quote.status !== "ACCEPTED") {
    throw new ApiError("Can only create jobs from accepted quotations", 409);
  }
  if (!quote.startDate) {
    throw new ApiError(
      "An estimated start date is required before this quotation can be accepted to a job.",
      409,
    );
  }

  // Check if job already exists for this quote
  const existing = await db.jobCosting.findFirst({ where: { quotationId, businessId } });
  if (existing) throw new ApiError("Job already exists for this quotation", 409);

  const job = await db.jobCosting.create({
    data: {
      businessId,
      quotationId,
      title: quote.title,
      status: "PLANNING",
      startedAt: new Date(),
    },
    include: JOB_INCLUDE,
  });

  return serializeJob(job);
}

export async function addCostEntry(
  ownerId: string,
  businessId: string,
  jobId: string,
  data: {
    type: string;
    description: string;
    amountPence: number;
    date?: Date;
    category?: string;
    notes?: string;
    assetId?: string;
  },
): Promise<JobCostEntryDto> {

  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
  });
  if (!job) throw new ApiError("Job not found", 404);

  if (!VALID_COST_TYPES.has(data.type)) {
    throw new ApiError("Invalid cost type", 400);
  }
  if (data.amountPence <= 0) {
    throw new ApiError("Amount must be positive", 400);
  }

  const entry = await db.jobCostEntry.create({
    data: {
      jobId,
      type: data.type,
      description: data.description.trim(),
      amountPence: BigInt(Math.round(data.amountPence)),
      date: data.date ?? new Date(),
      category: data.category?.trim() ?? null,
      notes: data.notes?.trim() ?? null,
      assetId: data.assetId ?? null,
    },
  });

  await recordJobActivity({
    businessId,
    organizationId: job.organizationId,
    jobId,
    type: "COST_ADDED",
    actorId: ownerId,
    metadata: {
      entryId: entry.id,
      type: entry.type,
      description: entry.description,
      amountPence: Number(entry.amountPence),
    },
  });

  // If the job already has an invoice, add a matching line item and recompute totals
  if (job.invoiceId) {
    const invoice = await db.invoice.findFirst({
      where: { id: job.invoiceId },
      include: { lineItems: { orderBy: { sortOrder: "asc" } } },
    });
    if (invoice) {
      const maxSort = invoice.lineItems.reduce((m, li) => Math.max(m, li.sortOrder), -1);
      const amountPence = Number(entry.amountPence);
      await db.invoiceLineItem.create({
        data: {
          invoiceId: invoice.id,
          jobCostEntryId: entry.id,
          description: entry.description,
          quantity: 1,
          unit: "",
          unitCostPence: BigInt(amountPence),
          vatRateBp: invoice.vatRateBp,
          sortOrder: maxSort + 1,
          isManual: true,
          isAiSuggested: false,
          isConfirmed: true,
          subtotalPence: BigInt(amountPence),
          totalPence: BigInt(amountPence),
        },
      });
      // Recompute invoice totals from all line items
      const allItems = await db.invoiceLineItem.findMany({
        where: { invoiceId: invoice.id },
        orderBy: { sortOrder: "asc" },
      });
      const mapped = allItems.map((li) => ({
        description: li.description,
        quantity: li.quantity,
        unit: li.unit,
        unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
        labourHours: li.labourHours,
        labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
        vatRateBp: li.vatRateBp,
        isManual: li.isManual,
        isAiSuggested: li.isAiSuggested,
        isConfirmed: li.isConfirmed,
      }));
      const totals = computeInvoiceTotals(mapped, { vatRateBp: invoice.vatRateBp, isCisReverseCharge: invoice.isCisReverseCharge });
      await db.invoice.update({
        where: { id: invoice.id },
        data: {
          netSubtotalPence: BigInt(totals.netSubtotalPence),
          vatAmountPence: BigInt(totals.vatAmountPence),
          grandTotalPence: BigInt(totals.grandTotalPence),
          cisVatWouldHaveBeenPence: totals.cisVatWouldHaveBeenPence === null ? null : BigInt(totals.cisVatWouldHaveBeenPence),
          isComputed: true,
        },
      });
    }
  }

  return serializeCostEntry(entry);
}

export async function removeCostEntry(businessId: string, entryId: string) {
  // Verify the entry belongs to a job owned by this business
  const entry = await db.jobCostEntry.findFirst({
    where: { id: entryId, job: { businessId } },
    include: { job: { select: { businessId: true, invoiceId: true } } },
  });
  if (!entry) throw new ApiError("Cost entry not found", 404);

  await db.jobCostEntry.delete({ where: { id: entryId } });

  // If the job has a linked invoice, remove the matching line item and recompute totals
  if (entry.job.invoiceId) {
    const lineItem = await db.invoiceLineItem.findFirst({
      where: { jobCostEntryId: entryId },
    });
    if (lineItem) {
      await db.invoiceLineItem.delete({ where: { id: lineItem.id } });
      // Recompute invoice totals from remaining line items
      const invoice = await db.invoice.findFirst({
        where: { id: entry.job.invoiceId },
      });
      if (invoice) {
        const allItems = await db.invoiceLineItem.findMany({
          where: { invoiceId: invoice.id },
          orderBy: { sortOrder: "asc" },
        });
        const mapped = allItems.map((li) => ({
          description: li.description,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
          labourHours: li.labourHours,
          labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
          vatRateBp: li.vatRateBp,
          isManual: li.isManual,
          isAiSuggested: li.isAiSuggested,
          isConfirmed: li.isConfirmed,
        }));
        const totals = computeInvoiceTotals(mapped, { vatRateBp: invoice.vatRateBp, isCisReverseCharge: invoice.isCisReverseCharge });
        await db.invoice.update({
          where: { id: invoice.id },
          data: {
            netSubtotalPence: BigInt(totals.netSubtotalPence),
            vatAmountPence: BigInt(totals.vatAmountPence),
            grandTotalPence: BigInt(totals.grandTotalPence),
            cisVatWouldHaveBeenPence: totals.cisVatWouldHaveBeenPence === null ? null : BigInt(totals.cisVatWouldHaveBeenPence),
            isComputed: true,
          },
        });
      }
    }
  }
}

export async function getJobForOwner(
  businessId: string,
  jobId: string,
): Promise<JobCostingDto> {

  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    include: JOB_INCLUDE,
  });
  if (!job) throw new ApiError("Job not found", 404);

  return serializeJob(job);
}

export async function listJobs(
  ownerId: string,
  businessId: string,
  filters?: { status?: string },
): Promise<JobCostingDto[]> {

  const where: Record<string, unknown> = { businessId };
  if (filters?.status) {
    where.status = filters.status;
  }

  const jobs = await db.jobCosting.findMany({
    where,
    include: JOB_INCLUDE,
    orderBy: { createdAt: "desc" },
  });

  return jobs.map(serializeJob);
}

export async function getJobSummary(businessId: string): Promise<JobSummary> {
  const jobs = await db.jobCosting.findMany({
    where: { businessId },
    include: {
      costEntries: { select: { amountPence: true } },
      invoice: { select: { grandTotalPence: true } },
    },
  });

  let totalRevenuePence = 0;
  let totalCostsPence = 0;
  let totalMarginBp = 0;
  let marginCount = 0;
  const byStatus: Record<string, number> = {};

  for (const job of jobs) {
    byStatus[job.status] = (byStatus[job.status] ?? 0) + 1;

    const costs = job.costEntries.reduce((s, e) => s + Number(e.amountPence), 0);
    totalCostsPence += costs;

    const revenue = Number(job.invoice?.grandTotalPence ?? 0);
    totalRevenuePence += revenue;

    if (revenue > 0) {
      const margin = ((revenue - costs) / revenue) * 10_000;
      totalMarginBp += Math.round(margin);
      marginCount++;
    }
  }

  return {
    totalJobs: jobs.length,
    totalRevenuePence,
    totalCostsPence,
    avgMarginBp: marginCount > 0 ? Math.round(totalMarginBp / marginCount) : 0,
    byStatus,
  };
}

export async function getCostSummary(businessId: string): Promise<CostSummary> {
  const entries = await db.jobCostEntry.findMany({
    where: { job: { businessId } },
    select: { type: true, amountPence: true },
  });

  const costByType: Record<string, number> = {};
  let totalPence = 0;

  for (const e of entries) {
    const amount = Number(e.amountPence);
    costByType[e.type] = (costByType[e.type] ?? 0) + amount;
    totalPence += amount;
  }

  return { costByType, totalPence };
}

export async function updateJobStatus(
  ownerId: string,
  businessId: string,
  jobId: string,
  status: string,
): Promise<JobCostingDto> {

  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
  });
  if (!job) throw new ApiError("Job not found", 404);

  const validStatuses = ["PLANNING", "IN_PROGRESS", "COMPLETED", "INVOICED"];
  if (!validStatuses.includes(status)) {
    throw new ApiError("Invalid status", 400);
  }

  const updateData: Record<string, unknown> = { status };
  if (status === "COMPLETED" && !job.completedAt) {
    updateData.completedAt = new Date();
  }

  const updated = await db.jobCosting.update({
    where: { id: jobId },
    data: updateData,
    include: JOB_INCLUDE,
  });

  await recordJobActivity({
    businessId,
    organizationId: job.organizationId,
    jobId,
    type: "JOB_STATUS_CHANGED",
    actorId: ownerId,
    metadata: { from: job.status, to: status },
  });

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(businessId, "job.status_changed", jobId).catch(() => {});

  return serializeJob(updated);
}

// ---------------------------------------------------------------------------
// Quote-to-Job Workflow
// ---------------------------------------------------------------------------

/**
 * Accept a quotation and create a job, copying line items as initial cost entries.
 * Idempotent — returns existing job if one already exists for this quote.
 */
export async function acceptQuoteToJob(
  businessId: string,
  quotationId: string,
): Promise<JobCostingDto> {
  // Check if job already exists
  const existing = await db.jobCosting.findFirst({ where: { quotationId, businessId } });
  if (existing) {
    return getJobForOwner(businessId, existing.id);
  }

  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId },
    include: { lineItems: { where: { isConfirmed: true }, orderBy: { sortOrder: "asc" } } },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  if (quote.status !== "ACCEPTED") {
    throw new ApiError("Can only create jobs from accepted quotations", 409);
  }
  if (!quote.startDate) {
    throw new ApiError(
      "An estimated start date is required before this quotation can be accepted to a job.",
      409,
    );
  }

  return db.$transaction(async (tx) => {
    // Create the job
    const job = await tx.jobCosting.create({
      data: {
        businessId,
        quotationId,
        title: quote.title,
        status: "PLANNING",
        startedAt: new Date(),
      },
    });

    // Copy confirmed line items as initial cost entries
    for (const li of quote.lineItems) {
      const totalPence = Number(li.totalPence ?? 0);
      if (totalPence <= 0) continue;

      // Map line item category to cost entry type
      const costType = mapCategoryToCostType(li.category);

      await tx.jobCostEntry.create({
        data: {
          jobId: job.id,
          type: costType,
          description: li.description,
          amountPence: BigInt(totalPence),
          date: new Date(),
          category: li.category,
        },
      });
    }

    const fullJob = await tx.jobCosting.findFirst({
      where: { id: job.id },
      include: JOB_INCLUDE,
    });
    return serializeJob(fullJob!);
  });
}

function mapCategoryToCostType(category: string): string {
  const map: Record<string, string> = {
    LABOUR: "LABOUR",
    MATERIAL: "MATERIAL",
    EQUIPMENT: "EQUIPMENT",
    SUBCONTRACTOR: "SUBCONTRACTOR",
    TRAVEL: "TRAVEL",
    DISPOSAL: "DISPOSAL",
    OTHER: "OTHER",
  };
  return map[category] ?? "OTHER";
}

/**
 * Convert a job to an invoice. Creates an invoice from the job's costs + a profit margin.
 */
export async function convertJobToInvoice(
  ownerId: string,
  businessId: string,
  jobId: string,
  opts: { profitMarginBp?: number; paymentDueDays?: number } = {},
): Promise<{ jobId: string; invoiceId: string; invoiceNumber: string }> {

  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    include: {
      costEntries: true,
      quotation: {
        include: { client: true, lineItems: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
  if (!job) throw new ApiError("Job not found", 404);
  if (job.invoiceId) throw new ApiError("Job already has an invoice", 409);
  if (job.status === "INVOICED") throw new ApiError("Job is already invoiced", 409);

  // Calculate total costs
  const totalCostsPence = job.costEntries.reduce((s, e) => s + Number(e.amountPence), 0);
  if (totalCostsPence <= 0) throw new ApiError("Job has no cost entries to invoice", 400);

  // Apply profit margin
  const profitMarginBp = opts.profitMarginBp ?? 0;
  const profitPence = Math.round((totalCostsPence * profitMarginBp) / 10_000);

  // Get business settings
  const settings = await db.businessSettings.findFirst({
    where: { businessId },
  });
  if (!settings) throw new ApiError("Business settings not found", 404);

  const result = await db.$transaction(async (tx) => {
    // Generate invoice number
    const now = new Date();
    const seq = await tx.business.upsert({
      where: { id: businessId },
      create: { ownerId: "", name: "", slug: "" }, // won't happen
      update: { invoiceSeq: { increment: 1 } },
    });
    const seqNum = seq.invoiceSeq;
    const year = now.getFullYear();
    const invoiceNumber = settings.invoiceNumberFormat
      .replace("{SEQ:5}", String(seqNum).padStart(5, "0"))
      .replace("{SEQ}", String(seqNum))
      .replace("{YYYY}", String(year));

    // Create invoice line items — one per cost entry so each is individually trackable
    const invoiceLineItems: Array<{
      description: string;
      quantity: number;
      unit: string;
      unitCostPence: number;
      labourHours: number | null;
      labourRatePencePerHour: number | null;
      vatRateBp: number;
      isManual: boolean;
      isAiSuggested: boolean;
      isConfirmed: boolean;
      jobCostEntryId: string;
    }> = [];

    for (const entry of job.costEntries) {
      invoiceLineItems.push({
        description: entry.description,
        quantity: 1,
        unit: "",
        unitCostPence: Number(entry.amountPence),
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: settings.vatRateBp,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        jobCostEntryId: entry.id,
      });
    }

    // Add profit line if margin > 0
    if (profitPence > 0) {
      invoiceLineItems.push({
        description: `Profit margin (${(profitMarginBp / 100).toFixed(1)}%)`,
        quantity: 1,
        unit: "",
        unitCostPence: profitPence,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: settings.vatRateBp,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        jobCostEntryId: "",
      });
    }

    // Use computeInvoiceTotals for consistent per-line VAT rounding
    const totals = computeInvoiceTotals(invoiceLineItems, { vatRateBp: settings.vatRateBp, isCisReverseCharge: false });
    const vatAmountPence = totals.vatAmountPence;
    const grandTotalPence = totals.grandTotalPence;
    const netPence = totals.netSubtotalPence;

    const paymentDueDays = Math.max(opts.paymentDueDays ?? settings.defaultInvoicePaymentDays, 1);
    const dueAt = new Date(now);
    dueAt.setDate(dueAt.getDate() + paymentDueDays);

    const billTo = job.quotation.client ? {
      billToName: job.quotation.client.name,
      billToCompanyName: job.quotation.client.companyName,
      billToAddressLine1: job.quotation.client.addressLine1,
      billToAddressLine2: job.quotation.client.addressLine2,
      billToCity: job.quotation.client.city,
      billToCounty: job.quotation.client.county,
      billToPostcode: job.quotation.client.postcode,
      billToPhone: job.quotation.client.phone,
      billToEmail: job.quotation.client.email,
    } : {};

    const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
    const organizationId = biz?.organizationId ?? "";

    const invoice = await tx.invoice.create({
      data: {
        businessId,
        organizationId,
        clientId: job.quotation.clientId,
        sourceQuotationId: job.quotationId,
        invoiceNumber,
        title: `${job.title} — invoice`,
        description: `Invoice for job: ${job.title}`,
        currency: job.quotation.currency || "GBP",
        clientIsBusiness: Boolean(job.quotation.client?.companyName),
        isVatRegistered: settings.isVatRegistered,
        vatNumber: settings.isVatRegistered ? settings.vatNumber : null,
        ...billTo,
        vatRateBp: settings.vatRateBp,
        statutoryInterestBaseRateBp: settings.statutoryInterestBaseRateBp,
        paymentTerms: settings.defaultInvoicePaymentTerms,
        paymentDueDays,
        status: "DRAFT",
        issuedAt: now,
        dueAt,
        netSubtotalPence: BigInt(netPence),
        vatAmountPence: BigInt(vatAmountPence),
        grandTotalPence: BigInt(grandTotalPence),
        isComputed: true,
        createdById: ownerId,
      },
    });

    // Create invoice line items
    for (let i = 0; i < invoiceLineItems.length; i++) {
      const li = invoiceLineItems[i];
      await tx.invoiceLineItem.create({
        data: {
          invoiceId: invoice.id,
          jobCostEntryId: li.jobCostEntryId || null,
          description: li.description,
          quantity: li.quantity,
          unit: li.unit,
          unitCostPence: BigInt(li.unitCostPence),
          vatRateBp: li.vatRateBp,
          sortOrder: i,
          isManual: li.isManual,
          isAiSuggested: li.isAiSuggested,
          isConfirmed: li.isConfirmed,
          subtotalPence: BigInt(li.unitCostPence),
          totalPence: BigInt(li.unitCostPence),
        },
      });
    }

    // Link job to invoice and update status
    await tx.jobCosting.update({
      where: { id: jobId },
      data: {
        invoiceId: invoice.id,
        status: "INVOICED",
        completedAt: job.completedAt ?? now,
      },
    });

    return {
      jobId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
    };
  });

  await recordJobActivity({
    businessId,
    organizationId: job.organizationId,
    jobId,
    type: "JOB_STATUS_CHANGED",
    actorId: ownerId,
    metadata: { from: job.status, to: "INVOICED", invoiceId: result.invoiceId },
  });

  // Fire-and-forget: dispatch webhook events
  dispatchWebhookEvent(businessId, "job.status_changed", jobId).catch(() => {});
  dispatchWebhookEvent(businessId, "invoice.created", result.invoiceId).catch(() => {});

  return result;
}

// ---------------------------------------------------------------------------
// Cost comparison — quotation estimates vs actual cost entries
// ---------------------------------------------------------------------------

export interface CostComparisonCategory {
  category: string;
  estimatedPence: number;
  actualPence: number;
  variancePence: number;
  varianceBp: number;
  status: "under" | "over" | "on_budget" | "no_estimate" | "no_actual";
}

export interface CostComparison {
  jobId: string;
  quotationNumber: string;
  totalEstimatedPence: number;
  totalActualPence: number;
  totalVariancePence: number;
  categories: CostComparisonCategory[];
}

/**
 * Compare quotation line item estimates against actual job cost entries,
 * grouped by category. Returns per-category and total variance.
 */
export async function getCostComparison(
  businessId: string,
  jobId: string,
): Promise<CostComparison> {
  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    include: {
      quotation: {
        include: {
          lineItems: { orderBy: { sortOrder: "asc" } },
        },
      },
      costEntries: true,
    },
  });
  if (!job) throw new ApiError("Job not found", 404);

  // Build estimates by category from quotation line items (confirmed only)
  const estimatesByCategory = new Map<string, number>();
  let totalEstimated = 0;
  for (const li of job.quotation.lineItems) {
    if (!li.isConfirmed) continue;
    const cat = li.category ?? "UNCATEGORISED";
    const amount = Number(li.totalPence ?? 0);
    estimatesByCategory.set(cat, (estimatesByCategory.get(cat) ?? 0) + amount);
    totalEstimated += amount;
  }

  // Build actuals by category from cost entries
  // Only count entries that are NOT the initial estimate copy (exclude "MATERIAL" entries
  // created by acceptQuoteToJob that have the original line item description).
  // We include all cost entries as actuals — the comparison is estimate vs reality.
  const actualsByCategory = new Map<string, number>();
  let totalActual = 0;
  for (const entry of job.costEntries) {
    const cat = entry.category ?? entry.type ?? "UNCATEGORISED";
    const amount = Number(entry.amountPence);
    actualsByCategory.set(cat, (actualsByCategory.get(cat) ?? 0) + amount);
    totalActual += amount;
  }

  // Merge all categories
  const allCategories = new Set([...estimatesByCategory.keys(), ...actualsByCategory.keys()]);

  const categories: CostComparisonCategory[] = [];
  for (const cat of allCategories) {
    const estimated = estimatesByCategory.get(cat) ?? 0;
    const actual = actualsByCategory.get(cat) ?? 0;
    const variance = actual - estimated;
    const varianceBp = estimated > 0 ? Math.round((variance / estimated) * 10_000) : 0;

    let status: CostComparisonCategory["status"];
    if (estimated === 0 && actual === 0) {
      status = "on_budget";
    } else if (estimated === 0) {
      status = "no_estimate";
    } else if (actual === 0) {
      status = "no_actual";
    } else if (variance === 0) {
      status = "on_budget";
    } else if (variance < 0) {
      status = "under";
    } else {
      status = "over";
    }

    categories.push({
      category: cat,
      estimatedPence: estimated,
      actualPence: actual,
      variancePence: variance,
      varianceBp,
      status,
    });
  }

  // Sort: categories with actuals first, then by variance (over budgets first)
  categories.sort((a, b) => {
    if (a.actualPence > 0 && b.actualPence === 0) return -1;
    if (a.actualPence === 0 && b.actualPence > 0) return 1;
    return Math.abs(b.variancePence) - Math.abs(a.variancePence);
  });

  return {
    jobId,
    quotationNumber: job.quotation.quoteNumber,
    totalEstimatedPence: totalEstimated,
    totalActualPence: totalActual,
    totalVariancePence: totalActual - totalEstimated,
    categories,
  };
}
