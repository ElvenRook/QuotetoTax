import "server-only";

import { db } from "@/server/db";
import { toNum } from "@/lib/utils";
import { toISODate } from "@/lib/format";
import { quotationTeamWhere } from "@/lib/team-scope";
import type { Prisma } from "@prisma/client";
import { QUOTE_INCLUDE, serializeQuote, type QuoteListOptions } from "@/server/quotations-types";
import { cached, DASHBOARD_TTL_MS, dashKey, userMetricsKey } from "@/server/dashboard-cache";

// Re-export for external consumers
export type { QuoteListOptions } from "@/server/quotations-types";

// ---------------------------------------------------------------------------
// Lazy quote-expiry sweep (throttled)
// ---------------------------------------------------------------------------
// Was an unconditional updateMany on every list/dashboard GET. pg_stat_statements
// showed it as pure per-request write churn, so it now runs at most once per
// business per minute — views stay truthful within 60s instead of on every call.
const SWEEP_EXPIRED_MIN_INTERVAL_MS = 60_000;
const lastSweepExpired = new Map<string, number>();

async function sweepExpiredQuotes(businessId: string): Promise<void> {
  const now = Date.now();
  const last = lastSweepExpired.get(businessId) ?? 0;
  if (now - last < SWEEP_EXPIRED_MIN_INTERVAL_MS) return;
  lastSweepExpired.set(businessId, now);
  await db.quotation.updateMany({
    where: { businessId, status: "SENT", validUntil: { lt: new Date() } },
    data: { status: "EXPIRED", expiredAt: { set: new Date() } },
  });
}

/** Per-user metrics data. */
export interface UserMetricsDto {
  quotationsCreated: number;
  quotationsAccepted: number;
  quotationsValueCreatedPence: number;
  quotationsValueAcceptedPence: number;
  invoicesCreated: number;
  invoicesValueCreatedPence: number;
  paymentsRecorded: number;
  paymentsValuePence: number;
  aiGenerations: number;
  recentActivityCount: number;
  recentQuotations: Array<{ id: string; quoteNumber: string; title: string; status: string; grandTotalPence: number | null; createdAt: string }>;
}

export async function listQuotations(businessId: string, opts: QuoteListOptions = {}) {
  // Lazily sweep to EXPIRED so the home/history views are always truthful.
  await sweepExpiredQuotes(businessId);

  const page = Math.max(opts.page ?? 1, 1);
  const limit = Math.min(opts.limit ?? 20, 100);
  const where: Prisma.QuotationWhereInput = {
    businessId,
    // Default view is the active list: archived quotations are hidden unless
    // the user explicitly filters for them (matches the archive/delete flow).
    ...(opts.status ? { status: opts.status } : { status: { not: "ARCHIVED" } }),
    ...(opts.createdById ? { createdById: opts.createdById } : {}),
    ...(opts.assignedToId ? { assignedToId: opts.assignedToId } : {}),
    ...quotationTeamWhere(opts.teamId),
    ...(opts.q
      ? {
          OR: [
            { title: { contains: opts.q } },
            { quoteNumber: { contains: opts.q } },
            { description: { contains: opts.q } },
            { client: { is: { name: { contains: opts.q } } } },
            { client: { is: { companyName: { contains: opts.q } } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.QuotationOrderByWithRelationInput =
    opts.sort === "value"
      ? { grandTotalPence: "desc" }
      : opts.sort === "updated"
        ? { updatedAt: "desc" }
        : { createdAt: "desc" };

  const [items, total] = await Promise.all([
    db.quotation.findMany({
      where,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
      include: QUOTE_INCLUDE,
    }),
    db.quotation.count({ where }),
  ]);

  return {
    items: items.map(serializeQuote),
    total,
    page,
    limit,
  };
}

interface DashboardStatsRow {
  draft: bigint;
  sent: bigint;
  accepted: bigint;
  rejected: bigint;
  expired: bigint;
  archived: bigint;
  total_value: bigint;
  accepted_value: bigint;
}

/** Dashboard counts/sums/recent lists — 30s in-process TTL (perf plan Phase 3).
 *  Staleness by design; see dashboard-cache.ts. */
export async function getDashboardStats(ownerId: string, businessId: string) {
  return cached(dashKey(businessId), DASHBOARD_TTL_MS, () => computeDashboardStats(ownerId, businessId));
}

async function computeDashboardStats(ownerId: string, businessId: string) {
  await sweepExpiredQuotes(businessId);

  // Counts + sums in one statement (was: groupBy + 2 aggregates = 3 queries).
  const [stats, recent, invoicingDue] = await Promise.all([
    db.$queryRaw<DashboardStatsRow[]>`
      SELECT
        count(*) FILTER (WHERE status::text = 'DRAFT') AS draft,
        count(*) FILTER (WHERE status::text = 'SENT') AS sent,
        count(*) FILTER (WHERE status::text = 'ACCEPTED') AS accepted,
        count(*) FILTER (WHERE status::text = 'REJECTED') AS rejected,
        count(*) FILTER (WHERE status::text = 'EXPIRED') AS expired,
        count(*) FILTER (WHERE status::text = 'ARCHIVED') AS archived,
        COALESCE(
          sum("grandTotalPence") FILTER (
            WHERE status::text IN ('SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED')
          ),
          0
        ) AS total_value,
        COALESCE(sum("grandTotalPence") FILTER (WHERE status::text = 'ACCEPTED'), 0) AS accepted_value
      FROM "Quotation"
      WHERE "businessId" = ${businessId}
    `,
    db.quotation.findMany({
      where: { businessId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: QUOTE_INCLUDE,
    }),
    // Jobs complete (accepted + completion date passed) but never invoiced.
    // Exclude quotations that already have a job — those should be invoiced from the job.
    db.quotation.findMany({
      where: {
        businessId,
        status: "ACCEPTED",
        completionDate: { lt: new Date() },
        invoices: { none: {} },
        jobCosting: { is: null },
      },
      orderBy: { completionDate: "asc" },
      take: 20,
      select: {
        id: true,
        quoteNumber: true,
        title: true,
        grandTotalPence: true,
        completionDate: true,
        client: { select: { name: true, companyName: true } },
      },
    }),
  ]);

  const s = stats[0];
  return {
    counts: {
      DRAFT: Number(s?.draft ?? 0),
      SENT: Number(s?.sent ?? 0),
      ACCEPTED: Number(s?.accepted ?? 0),
      REJECTED: Number(s?.rejected ?? 0),
      EXPIRED: Number(s?.expired ?? 0),
      ARCHIVED: Number(s?.archived ?? 0),
    },
    totalValuePence: toNum(s?.total_value ?? 0) ?? 0,
    acceptedValuePence: toNum(s?.accepted_value ?? 0) ?? 0,
    recent: recent.map(serializeQuote),
    invoicingDue: invoicingDue.map((q) => ({
      quoteId: q.id,
      quoteNumber: q.quoteNumber,
      title: q.title,
      clientName: q.client?.companyName || q.client?.name || null,
      grandTotalPence: toNum(q.grandTotalPence) ?? 0,
      completionDate: q.completionDate ? toISODate(q.completionDate) : null,
    })),
  };
}

/** Accepted quotations available to be turned into an invoice.
 *  Excludes quotations that already have a job — those should be invoiced from the job. */
export async function listAcceptedQuotations(businessId: string) {
  const rows = await db.quotation.findMany({
    where: { businessId, status: "ACCEPTED", jobCosting: { is: null } },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { client: true },
  });
  return rows.map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title,
    grandTotalPence: q.grandTotalPence !== null ? Number(q.grandTotalPence) : null,
    client: q.client ? q.client.companyName || q.client.name : null,
    updatedAt: q.updatedAt,
  }));
}

interface UserMetricsRow {
  quotations_created: bigint;
  quotations_accepted: bigint;
  value_created: bigint;
  value_accepted: bigint;
  invoices_created: bigint;
  payments_recorded: bigint;
  payments_value: bigint;
  ai_generations: bigint;
  recent_activity: bigint;
  recent_quotations: Array<{
    id: string;
    quoteNumber: string;
    title: string | null;
    status: string;
    grandTotalPence: number | null;
    createdAt: number;
  }> | null;
}

/** Per-user personal performance metrics — 30s in-process TTL (perf plan Phase 3). */
export async function getUserMetrics(userId: string, businessId: string): Promise<UserMetricsDto> {
  return cached(userMetricsKey(businessId, userId), DASHBOARD_TTL_MS, () => computeUserMetrics(userId, businessId));
}

async function computeUserMetrics(userId: string, businessId: string): Promise<UserMetricsDto> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // All counts/sums + the recent-quotes list in one statement (was 11 queries).
  const rows = await db.$queryRaw<UserMetricsRow[]>`
    SELECT
      (SELECT count(*) FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "createdById" = ${userId}) AS quotations_created,
      (SELECT count(*) FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "createdById" = ${userId}
          AND status::text = 'ACCEPTED') AS quotations_accepted,
      (SELECT COALESCE(sum("grandTotalPence"), 0) FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "createdById" = ${userId}) AS value_created,
      (SELECT COALESCE(sum("grandTotalPence"), 0) FROM "Quotation"
        WHERE "businessId" = ${businessId} AND "createdById" = ${userId}
          AND status::text = 'ACCEPTED') AS value_accepted,
      (SELECT count(*) FROM "Invoice"
        WHERE "businessId" = ${businessId} AND "createdById" = ${userId}) AS invoices_created,
      (SELECT count(*) FROM "InvoicePayment"
        WHERE "businessId" = ${businessId} AND "recordedById" = ${userId}) AS payments_recorded,
      (SELECT COALESCE(sum("amountPence"), 0) FROM "InvoicePayment"
        WHERE "businessId" = ${businessId} AND "recordedById" = ${userId}) AS payments_value,
      (SELECT count(*) FROM "AiGeneration"
        WHERE "businessId" = ${businessId} AND "userId" = ${userId}) AS ai_generations,
      (SELECT count(*) FROM "AuditEvent"
        WHERE "businessId" = ${businessId} AND "userId" = ${userId}
          AND "createdAt" >= ${since}) AS recent_activity,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', q."id",
          'quoteNumber', q."quoteNumber",
          'title', q."title",
          'status', q."status"::text,
          'grandTotalPence', q."grandTotalPence",
          'createdAt', (EXTRACT(EPOCH FROM q."createdAt") * 1000)::bigint
        ))
        FROM (
          SELECT "id", "quoteNumber", "title", "status", "grandTotalPence", "createdAt"
          FROM "Quotation"
          WHERE "businessId" = ${businessId} AND "createdById" = ${userId}
          ORDER BY "createdAt" DESC
          LIMIT 3
        ) q
      ), '[]'::jsonb) AS recent_quotations
  `;

  const r = rows[0];
  const recentQuotations = (r?.recent_quotations ?? []).map((q) => ({
    id: q.id,
    quoteNumber: q.quoteNumber,
    title: q.title as string,
    status: q.status,
    grandTotalPence: toNum(q.grandTotalPence) ?? 0,
    createdAt: new Date(q.createdAt).toISOString(),
  }));

  return {
    quotationsCreated: Number(r?.quotations_created ?? 0),
    quotationsAccepted: Number(r?.quotations_accepted ?? 0),
    quotationsValueCreatedPence: toNum(r?.value_created ?? 0) ?? 0,
    quotationsValueAcceptedPence: toNum(r?.value_accepted ?? 0) ?? 0,
    invoicesCreated: Number(r?.invoices_created ?? 0),
    invoicesValueCreatedPence: 0,
    paymentsRecorded: Number(r?.payments_recorded ?? 0),
    paymentsValuePence: toNum(r?.payments_value ?? 0) ?? 0,
    aiGenerations: Number(r?.ai_generations ?? 0),
    recentActivityCount: Number(r?.recent_activity ?? 0),
    recentQuotations,
  };
}

/** Per-user invoice totals. */
export async function getInvoiceUserMetrics(userId: string, businessId: string): Promise<{ valueCreatedPence: number }> {
  const { _sum } = await db.invoice.aggregate({
    where: { businessId, createdById: userId, grandTotalPence: { not: null } },
    _sum: { grandTotalPence: true },
  });
  return { valueCreatedPence: toNum(_sum.grandTotalPence) ?? 0 };
}
