import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import {
  getXeroAccountMapping,
  isXeroPushEnabled,
  missingAccountCodes,
  pushClient,
  pushExpense,
  pushInvoice,
  pushMileage,
  pushPayment,
  pushSupplier,
  pushSupplierBill,
  type XeroSyncEntity,
} from "@/server/xero-push";
import { taxYearEnd, taxYearStart } from "@/server/tax-quarters";

// ---------------------------------------------------------------------------
// Period batch push (Phase C.1 rework): the user presses "Send this period to
// Xero" once per quarter / tax year. Everything is manual — nothing here runs
// automatically. One PushJob row tracks progress; execution runs in the
// pg-boss queue worker (in-process fallback when the queue is unavailable).
//
// Records pushed, in dependency order:
//   clients of period invoices → suppliers of period bills → invoices →
//   payments recorded in the period → supplier bills (with payment leg) →
//   expenses → mileage.
//
// Per-record try/catch (mirror of scheduler sweep): one bad invoice fails
// alone, lands in errorsJson + its XeroSyncLink ERROR, never aborts the run.
// ---------------------------------------------------------------------------

export type PushJobScope = "QUARTER" | "YEAR";

export const PUSH_JOB_STATUSES = [
  "pending",
  "processing",
  "completed",
  "completed_with_errors",
  "failed",
] as const;
export type PushJobStatus = (typeof PUSH_JOB_STATUSES)[number];

const MAX_STORED_ERRORS = 100;
const MAX_ERROR_LENGTH = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PushJobPeriodInput {
  scope: PushJobScope;
  taxYear: number;
  quarter?: number | null;
}

export interface PushJobPeriod {
  startDate: Date;
  endDate: Date;
}

export interface PushJobError {
  entity: XeroSyncEntity;
  localId: string;
  label: string;
  error: string;
}

/** Inclusive period bounds → half-open query range covering the whole last day. */
function dayAfter(end: Date): Date {
  return new Date(end.getTime() + DAY_MS);
}

/**
 * Resolve the concrete date range for a period. QUARTER reads the business's
 * TaxQuarter row (authoritative — businesses can have custom dates); YEAR uses
 * the fixed UK tax-year helpers (6 Apr → 5 Apr).
 */
export async function resolvePushPeriod(
  businessId: string,
  input: PushJobPeriodInput,
): Promise<PushJobPeriod> {
  if (input.scope === "YEAR") {
    return { startDate: taxYearStart(input.taxYear), endDate: taxYearEnd(input.taxYear) };
  }
  const quarter = await db.taxQuarter.findFirst({
    where: { businessId, taxYear: input.taxYear, quarter: input.quarter ?? -1 },
    select: { startDate: true, endDate: true },
  });
  if (!quarter) throw new ApiError("Tax quarter not found", 404);
  return { startDate: quarter.startDate, endDate: quarter.endDate };
}

/** Pre-flight for the route: push enabled + the account mapping is complete. */
export async function assertPushReady(businessId: string): Promise<void> {
  if (!(await isXeroPushEnabled(businessId))) {
    throw new ApiError(
      "Xero push is not ready — enable it and connect Xero in Settings → Integrations",
      409,
    );
  }
  const mapping = await getXeroAccountMapping(businessId);
  const missing = missingAccountCodes(mapping);
  if (missing.length > 0) {
    throw new ApiError(
      `Xero account codes are incomplete: ${missing.join(", ")} — set them in Settings → Integrations`,
      409,
    );
  }
}

/** Latest job for this exact period — lets the UI resume progress after reload. */
export async function findLatestPushJob(
  businessId: string,
  input: PushJobPeriodInput,
  startDate: Date,
  endDate: Date,
) {
  return db.pushJob.findFirst({
    where: {
      businessId,
      provider: "xero",
      scope: input.scope,
      taxYear: input.taxYear,
      quarter: input.scope === "QUARTER" ? (input.quarter ?? -1) : null,
      startDate,
      endDate,
    },
    orderBy: { createdAt: "desc" },
  });
}

/** A pending/processing job for this exact period — double-trigger guard. */
export async function findActivePushJob(
  businessId: string,
  input: PushJobPeriodInput,
  startDate: Date,
  endDate: Date,
) {
  return db.pushJob.findFirst({
    where: {
      businessId,
      provider: "xero",
      scope: input.scope,
      taxYear: input.taxYear,
      quarter: input.scope === "QUARTER" ? (input.quarter ?? -1) : null,
      startDate,
      endDate,
      status: { in: ["pending", "processing"] },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPushJob(params: {
  businessId: string;
  userId: string;
  input: PushJobPeriodInput;
  period: PushJobPeriod;
}) {
  return db.pushJob.create({
    data: {
      businessId: params.businessId,
      userId: params.userId,
      provider: "xero",
      scope: params.input.scope,
      taxYear: params.input.taxYear,
      quarter: params.input.scope === "QUARTER" ? (params.input.quarter ?? null) : null,
      startDate: params.period.startDate,
      endDate: params.period.endDate,
    },
  });
}

export function serializePushJob(job: {
  id: string;
  scope: string;
  taxYear: number;
  quarter: number | null;
  startDate: Date;
  endDate: Date;
  status: string;
  totalItems: number;
  processedItems: number;
  pushedCount: number;
  failedCount: number;
  skippedCount: number;
  errorsJson: string | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}) {
  let errors: PushJobError[] = [];
  if (job.errorsJson) {
    try {
      const parsed: unknown = JSON.parse(job.errorsJson);
      if (Array.isArray(parsed)) errors = parsed as PushJobError[];
    } catch {
      errors = [];
    }
  }
  const progress =
    job.totalItems > 0 ? Math.round((job.processedItems / job.totalItems) * 100) : job.status === "pending" ? 0 : 100;
  return {
    id: job.id,
    scope: job.scope,
    taxYear: job.taxYear,
    quarter: job.quarter,
    startDate: job.startDate.toISOString(),
    endDate: job.endDate.toISOString(),
    status: job.status,
    totalItems: job.totalItems,
    processedItems: job.processedItems,
    pushedCount: job.pushedCount,
    failedCount: job.failedCount,
    skippedCount: job.skippedCount,
    progress,
    errors,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// Period loader — ordered so contacts exist before the documents that use them
// ---------------------------------------------------------------------------

interface PeriodItem {
  entity: XeroSyncEntity;
  id: string;
  label: string;
  push: () => Promise<{ pushed: boolean; state: { status: string; lastError: string | null } }>;
}

async function loadPeriodItems(
  businessId: string,
  period: PushJobPeriod,
): Promise<PeriodItem[]> {
  const range = { gte: period.startDate, lt: dayAfter(period.endDate) };

  const [invoices, payments, bills, expenses, mileage] = await Promise.all([
    db.invoice.findMany({
      where: { businessId, status: { notIn: ["DRAFT", "VOID"] }, issuedAt: range },
      select: { id: true, invoiceNumber: true, clientId: true, billToName: true },
    }),
    db.invoicePayment.findMany({
      where: { businessId, receivedAt: range },
      select: { id: true, paymentRef: true },
    }),
    db.supplierBill.findMany({
      where: { businessId, status: { not: "DRAFT" }, dateIssued: range },
      select: { id: true, billNumber: true, supplierId: true },
    }),
    db.businessExpense.findMany({
      where: { businessId, date: range },
      select: { id: true, description: true },
    }),
    db.mileageLog.findMany({
      where: { businessId, date: range },
      select: { id: true, distanceMiles: true },
    }),
  ]);

  // Contacts referenced by this period's documents (deduped).
  const clientIds = [...new Set(invoices.map((i) => i.clientId).filter((id): id is string => !!id))];
  const supplierIds = [...new Set(bills.map((b) => b.supplierId).filter((id): id is string => !!id))];

  const [clients, suppliers] = await Promise.all([
    clientIds.length > 0
      ? db.client.findMany({
          where: { businessId, id: { in: clientIds }, deletedAt: null },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    supplierIds.length > 0
      ? db.supplier.findMany({
          where: { businessId, id: { in: supplierIds } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const cap = (value: string, max = 80): string =>
    value.length > max ? `${value.slice(0, max)}…` : value;

  const items: PeriodItem[] = [];

  for (const client of clients) {
    items.push({
      entity: "client",
      id: client.id,
      label: cap(client.name),
      push: () => pushClient(businessId, client.id),
    });
  }
  for (const supplier of suppliers) {
    items.push({
      entity: "supplier",
      id: supplier.id,
      label: cap(supplier.name),
      push: () => pushSupplier(businessId, supplier.id),
    });
  }
  for (const invoice of invoices) {
    items.push({
      entity: "invoice",
      id: invoice.id,
      label: cap(invoice.invoiceNumber),
      push: () => pushInvoice(businessId, invoice.id),
    });
  }
  for (const payment of payments) {
    items.push({
      entity: "payment",
      id: payment.id,
      label: cap(payment.paymentRef ?? "Payment"),
      push: () => pushPayment(businessId, payment.id),
    });
  }
  for (const bill of bills) {
    items.push({
      entity: "bill",
      id: bill.id,
      label: cap(bill.billNumber),
      push: () => pushSupplierBill(businessId, bill.id),
    });
  }
  for (const expense of expenses) {
    items.push({
      entity: "expense",
      id: expense.id,
      label: cap(expense.description),
      push: () => pushExpense(businessId, expense.id),
    });
  }
  for (const log of mileage) {
    items.push({
      entity: "mileage",
      id: log.id,
      label: `Mileage ${log.distanceMiles} mi`,
      push: () => pushMileage(businessId, log.id),
    });
  }

  return items;
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

function truncateError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH)}…` : message;
}

/**
 * Execute one PushJob end to end. Safe to re-run after a crash (counters
 * reset, every push is idempotent via XeroSyncLink). Never throws — failures
 * are recorded on the row so the UI poll always resolves.
 */
export async function runPushJob(jobId: string): Promise<void> {
  const job = await db.pushJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (job.status === "completed" || job.status === "completed_with_errors") return; // double delivery

  await db.pushJob.update({
    where: { id: jobId },
    data: {
      status: "processing",
      startedAt: job.startedAt ?? new Date(),
      processedItems: 0,
      pushedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      errorsJson: null,
      errorMessage: null,
    },
  });

  const finish = async (
    status: PushJobStatus,
    extra: { errorMessage?: string; errors?: PushJobError[] } = {},
  ) => {
    await db.pushJob.update({
      where: { id: jobId },
      data: {
        status,
        finishedAt: new Date(),
        ...(extra.errorMessage !== undefined ? { errorMessage: extra.errorMessage } : {}),
        ...(extra.errors !== undefined
          ? { errorsJson: extra.errors.length > 0 ? JSON.stringify(extra.errors) : null }
          : {}),
      },
    });
  };

  try {
    // The flag can be turned off after the job was created — refuse cleanly.
    if (!(await isXeroPushEnabled(job.businessId))) {
      await finish("failed", {
        errorMessage: "Xero push was disabled before the batch started — enable it in Settings → Integrations",
      });
      return;
    }

    const items = await loadPeriodItems(job.businessId, {
      startDate: job.startDate,
      endDate: job.endDate,
    });

    await db.pushJob.update({ where: { id: jobId }, data: { totalItems: items.length } });

    let processed = 0;
    let pushed = 0;
    let failed = 0;
    let skipped = 0;
    const errors: PushJobError[] = [];

    for (const item of items) {
      try {
        const outcome = await item.push();
        if (outcome.state.status === "SYNCED") {
          pushed += 1;
        } else if (outcome.state.status === "ERROR") {
          failed += 1;
          if (errors.length < MAX_STORED_ERRORS) {
            errors.push({
              entity: item.entity,
              localId: item.id,
              label: item.label,
              error: outcome.state.lastError ?? "unknown error",
            });
          }
        } else {
          // NOT_CONFIGURED mid-run (flag toggled off) or idempotent no-op.
          skipped += 1;
        }
      } catch (e) {
        failed += 1;
        const message = truncateError(e);
        if (errors.length < MAX_STORED_ERRORS) {
          errors.push({ entity: item.entity, localId: item.id, label: item.label, error: message });
        }
        log("warn", "xero.batch_item_failed", {
          jobId,
          businessId: job.businessId,
          entity: item.entity,
          localId: item.id,
          error: message,
        });
      }

      processed += 1;
      await db.pushJob.update({
        where: { id: jobId },
        data: {
          processedItems: processed,
          pushedCount: pushed,
          failedCount: failed,
          skippedCount: skipped,
          ...(errors.length <= MAX_STORED_ERRORS
            ? { errorsJson: errors.length > 0 ? JSON.stringify(errors) : null }
            : {}),
        },
      });
    }

    await finish(failed > 0 ? "completed_with_errors" : "completed", { errors });
    log("info", "xero.batch_complete", {
      jobId,
      businessId: job.businessId,
      total: items.length,
      pushed,
      failed,
      skipped,
    });
  } catch (e) {
    const message = truncateError(e);
    log("error", "xero.batch_failed", { jobId, businessId: job.businessId, error: message });
    await finish("failed", { errorMessage: message });
  }
}
