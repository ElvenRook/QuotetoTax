import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { log } from "@/lib/log";
import { toNum } from "@/lib/utils";
import { formatPenceAsGBP } from "@/lib/money";
import { applyTotals } from "@/server/quotations";
import { QUOTE_INCLUDE, type QuoteRow } from "@/server/quotations-types";
import { calcConfigFromQuote, calcInputsFromItems } from "@/server/quote-calc";
import { getShareLink, createShareLink } from "@/server/shares-core";
import { NOTIFICATION_TYPES, notifyAssignedUser } from "@/server/notifications";
import { dispatchWebhookEvent } from "@/server/webhooks";
import {
  canEditVariation,
  projectVariationImpact,
  variationLineDescription,
  type VariationProjection,
  type VariationStatus,
} from "@/lib/variations";
import type { CalcLineItemInput } from "@/lib/calc/types";
import type { LineItemCategory, Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Job variations (change orders) — PM-3.
//
// Money path: approval is the ONLY place a variation touches money, and it
// does so through the house pattern — lock the quote row, consume a
// QuotationRevision snapshot, append ONE confirmed quotation line item, then
// recompute every *Pence column with applyTotals (integer calc engine).
// Declined variations never touch the quotation or any cost row.
//
// Auth contexts share the same cores (mirrors shares-accept.ts):
//   • share link — token resolves businessId + variationId (customer)
//   • owner session — routes pass session user id (in-person e-sign capture)
// ---------------------------------------------------------------------------

export interface VariationDto {
  id: string;
  jobId: string;
  title: string;
  description: string | null;
  category: LineItemCategory;
  amountPence: number;
  status: VariationStatus;
  sentAt: string | null;
  acceptedAt: string | null;
  acceptedByName: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  quotationLineItemId: string | null;
  revisionNumber: number | null;
  createdAt: string;
  updatedAt: string;
  // Live quotation context + projection (what approving does to the contract).
  contractGrandTotalPence: number;
  beforeGrandTotalPence: number;
  afterGrandTotalPence: number;
  netDeltaPence: number;
  vatDeltaPence: number;
  grandDeltaPence: number;
  /** True when the job already has an issued invoice (approving won't change it). */
  invoiceIssued: boolean;
}

export interface VariationActionorInput {
  name: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface VariationDeclineInput {
  name?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

type VariationRow = Prisma.JobVariationGetPayload<Record<string, never>>;

// ---------------------------------------------------------------------------
// Projection helpers (pure, given loaded rows)
// ---------------------------------------------------------------------------

/** The candidate line item an approval will append (quantity 1, net amount;
 *  markupBp null so the engine applies the parent quote's category config). */
function candidateLineFor(variation: {
  category: LineItemCategory;
  amountPence: bigint | number;
}): CalcLineItemInput {
  return {
    category: variation.category,
    quantity: 1,
    unit: "",
    unitCostPence: Number(variation.amountPence),
    labourHours: null,
    labourRatePencePerHour: null,
    markupBp: null,
    isConfirmed: true,
  };
}

/** Project what this variation does to the contract total against the quote's
 *  CURRENT line items:
 *   • APPROVED — the line is already in the quote; measure its contribution
 *     by projecting without it vs. with it (excludes by line item id).
 *   • DRAFT/SENT/DECLINED — hypothetical: current items vs current + candidate. */
export function projectVariationForQuote(
  quote: Pick<QuoteRow, "lineItems"> & Parameters<typeof calcConfigFromQuote>[0],
  variation: {
    status: VariationStatus;
    category: LineItemCategory;
    amountPence: bigint | number;
    quotationLineItemId: string | null;
  },
): VariationProjection {
  const config = calcConfigFromQuote(quote);
  const allItems = calcInputsFromItems(quote.lineItems);

  if (variation.status === "APPROVED" && variation.quotationLineItemId) {
    const beforeItems = calcInputsFromItems(
      quote.lineItems.filter((li) => li.id !== variation.quotationLineItemId),
    );
    return projectVariationImpact(config, beforeItems, allItems);
  }

  return projectVariationImpact(config, allItems, [...allItems, candidateLineFor(variation)]);
}

function serializeVariation(
  v: VariationRow,
  quote: Pick<QuoteRow, "lineItems" | "grandTotalPence"> & Parameters<typeof calcConfigFromQuote>[0],
  invoiceIssued: boolean,
): VariationDto {
  const p = projectVariationForQuote(quote, v);
  return {
    id: v.id,
    jobId: v.jobId,
    title: v.title,
    description: v.description,
    category: v.category,
    amountPence: Number(v.amountPence),
    status: v.status,
    sentAt: v.sentAt ? v.sentAt.toISOString() : null,
    acceptedAt: v.acceptedAt ? v.acceptedAt.toISOString() : null,
    acceptedByName: v.acceptedByName,
    declinedAt: v.declinedAt ? v.declinedAt.toISOString() : null,
    declineReason: v.declineReason,
    quotationLineItemId: v.quotationLineItemId,
    revisionNumber: v.revisionNumber,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
    contractGrandTotalPence: toNum(quote.grandTotalPence) ?? 0,
    beforeGrandTotalPence: p.beforeGrandTotalPence,
    afterGrandTotalPence: p.afterGrandTotalPence,
    netDeltaPence: p.netDeltaPence,
    vatDeltaPence: p.vatDeltaPence,
    grandDeltaPence: p.grandDeltaPence,
    invoiceIssued,
  };
}

// ---------------------------------------------------------------------------
// Shared internals
// ---------------------------------------------------------------------------

interface JobContext {
  jobId: string;
  quotationId: string;
  organizationId: string | null;
  invoiceId: string | null;
}

async function loadJobContext(businessId: string, jobId: string): Promise<JobContext> {
  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    select: { id: true, quotationId: true, organizationId: true, invoiceId: true },
  });
  if (!job) throw new ApiError("Job not found", 404);
  return {
    jobId: job.id,
    quotationId: job.quotationId,
    organizationId: job.organizationId,
    invoiceId: job.invoiceId,
  };
}

interface BusinessContext {
  ownerId: string;
  organizationId: string | null;
}

async function loadBusinessContext(businessId: string): Promise<BusinessContext> {
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { ownerId: true, organizationId: true },
  });
  if (!business) throw new ApiError("Business not found", 404);
  return business;
}

/** Transaction-safe job-activity write (recordJobActivity uses the global
 *  client, which would escape an enclosing transaction). */
async function txActivity(
  tx: Prisma.TransactionClient,
  input: {
    businessId: string;
    organizationId: string | null;
    jobId: string;
    type: "VARIATION_CREATED" | "VARIATION_SENT" | "VARIATION_APPROVED" | "VARIATION_DECLINED";
    actorId?: string | null;
    body: string;
    metadata: Record<string, unknown>;
  },
): Promise<void> {
  await tx.jobActivity.create({
    data: {
      businessId: input.businessId,
      organizationId: input.organizationId,
      jobId: input.jobId,
      type: input.type,
      body: input.body,
      actorId: input.actorId ?? null,
      metadataJson: JSON.stringify(input.metadata),
    },
  });
}

function assertVariationActionable(v: { status: VariationStatus }, action: string): void {
  if (v.status === "APPROVED") {
    throw new ApiError(`This variation has already been approved — cannot ${action}.`, 409);
  }
  if (v.status === "DECLINED") {
    throw new ApiError(`This variation was declined — cannot ${action}.`, 409);
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** List a job's variations (tenant-scoped through the job), each with a
 *  projection against the live quotation. 404s for another tenant's job. */
export async function listVariations(businessId: string, jobId: string): Promise<VariationDto[]> {
  const job = await loadJobContext(businessId, jobId);
  const [variations, quote] = await Promise.all([
    db.jobVariation.findMany({
      where: { jobId: job.jobId, businessId },
      orderBy: { createdAt: "desc" },
    }),
    db.quotation.findFirst({
      where: { id: job.quotationId, businessId },
      include: QUOTE_INCLUDE,
    }),
  ]);
  if (!quote) throw new ApiError("Quotation not found", 404);
  return variations.map((v) => serializeVariation(v, quote, Boolean(job.invoiceId)));
}

// ---------------------------------------------------------------------------
// CRUD (DRAFT lifecycle)
// ---------------------------------------------------------------------------

export interface VariationCreateInput {
  title: string;
  description?: string | null;
  category?: LineItemCategory;
  amountPence: number;
}

export async function createVariation(
  businessId: string,
  jobId: string,
  actorId: string,
  input: VariationCreateInput,
): Promise<VariationDto> {
  const job = await loadJobContext(businessId, jobId);
  const created = await db.$transaction(async (tx) => {
    const row = await tx.jobVariation.create({
      data: {
        businessId,
        organizationId: job.organizationId,
        jobId: job.jobId,
        title: input.title,
        description: input.description ?? null,
        category: input.category ?? "OTHER",
        amountPence: BigInt(input.amountPence),
        createdById: actorId,
      },
    });
    await txActivity(tx, {
      businessId,
      organizationId: job.organizationId,
      jobId: job.jobId,
      type: "VARIATION_CREATED",
      actorId,
      body: `Variation raised: ${row.title}`,
      metadata: { variationId: row.id, amountPence: Number(row.amountPence) },
    });
    return row;
  });

  const quote = await db.quotation.findFirst({
    where: { id: job.quotationId, businessId },
    include: QUOTE_INCLUDE,
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  return serializeVariation(created, quote, Boolean(job.invoiceId));
}

export interface VariationPatchInput {
  title?: string;
  description?: string | null;
  category?: LineItemCategory;
  amountPence?: number;
}

export async function updateVariation(
  businessId: string,
  variationId: string,
  patch: VariationPatchInput,
): Promise<VariationDto> {
  const existing = await db.jobVariation.findFirst({
    where: { id: variationId, businessId },
    include: { job: { select: { quotationId: true, invoiceId: true } } },
  });
  if (!existing) throw new ApiError("Variation not found", 404);
  if (!canEditVariation(existing.status)) {
    throw new ApiError(
      `Only draft variations can be edited — this one is ${existing.status.toLowerCase()}.`,
      409,
    );
  }

  const data: Prisma.JobVariationUpdateInput = {};
  if (patch.title !== undefined) data.title = patch.title;
  if (patch.description !== undefined) data.description = patch.description;
  if (patch.category !== undefined) data.category = patch.category;
  if (patch.amountPence !== undefined) data.amountPence = BigInt(patch.amountPence);
  if (Object.keys(data).length > 0) {
    await db.jobVariation.update({ where: { id: variationId }, data });
  }

  const fresh = await db.jobVariation.findFirst({ where: { id: variationId, businessId } });
  if (!fresh) throw new ApiError("Variation not found", 404);
  const quote = await db.quotation.findFirst({
    where: { id: existing.job.quotationId, businessId },
    include: QUOTE_INCLUDE,
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  return serializeVariation(fresh, quote, Boolean(existing.job.invoiceId));
}

export async function deleteVariation(businessId: string, variationId: string): Promise<void> {
  const existing = await db.jobVariation.findFirst({
    where: { id: variationId, businessId },
    select: { id: true, status: true, title: true },
  });
  if (!existing) throw new ApiError("Variation not found", 404);
  if (existing.status === "APPROVED") {
    throw new ApiError(
      "Approved variations are part of the quotation's audit trail and cannot be deleted.",
      409,
    );
  }
  // Share links cascade-delete with the row (schema onDelete: Cascade), so any
  // live SENT token dies with it.
  await db.jobVariation.delete({ where: { id: variationId } });
}

// ---------------------------------------------------------------------------
// Send / revoke (share link lifecycle)
// ---------------------------------------------------------------------------

export interface VariationSendResult {
  url: string;
  expiresAt: Date;
  variationId: string;
}

/** Flip DRAFT → SENT and mint the revocable 30-day approval link atomically.
 *  Returns the URL — the route audits/broadcasts and hands it to the owner. */
export async function sendVariation(
  businessId: string,
  variationId: string,
  actorId: string,
): Promise<VariationSendResult> {
  const business = await loadBusinessContext(businessId);
  return db.$transaction(async (tx) => {
    const variation = await tx.jobVariation.findFirst({
      where: { id: variationId, businessId },
      select: { id: true, jobId: true, title: true, status: true },
    });
    if (!variation) throw new ApiError("Variation not found", 404);
    if (variation.status !== "DRAFT") {
      throw new ApiError(`Only draft variations can be sent — this one is ${variation.status.toLowerCase()}.`, 409);
    }

    const claimed = await tx.jobVariation.updateMany({
      where: { id: variationId, businessId, status: "DRAFT" },
      data: { status: "SENT", sentAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new ApiError("This variation has already been sent.", 409);
    }

    const link = await createShareLink(businessId, { variationId }, tx);

    await txActivity(tx, {
      businessId,
      organizationId: business.organizationId,
      jobId: variation.jobId,
      type: "VARIATION_SENT",
      actorId,
      body: `Sent for approval: ${variation.title}`,
      metadata: { variationId, expiresAt: link.expiresAt.toISOString() },
    });

    return { url: link.url, expiresAt: link.expiresAt, variationId };
  });
}

/** SENT → DRAFT: kill every live token so the customer link stops working.
 *  The variation can then be edited and re-sent with a fresh link. */
export async function revokeVariation(
  businessId: string,
  variationId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const variation = await tx.jobVariation.findFirst({
      where: { id: variationId, businessId },
      select: { id: true, jobId: true, title: true, status: true },
    });
    if (!variation) throw new ApiError("Variation not found", 404);
    if (variation.status !== "SENT") {
      throw new ApiError(`Only a variation awaiting approval can be revoked.`, 409);
    }

    const claimed = await tx.jobVariation.updateMany({
      where: { id: variationId, businessId, status: "SENT" },
      data: { status: "DRAFT", sentAt: null },
    });
    if (claimed.count === 0) {
      throw new ApiError("This variation has already been actioned.", 409);
    }
    await tx.shareLink.updateMany({
      where: { variationId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}

// ---------------------------------------------------------------------------
// Approval core — the money path
// ---------------------------------------------------------------------------

export interface VariationActionResult {
  variationId: string;
  status: "APPROVED" | "DECLINED";
  actionedAt: Date;
  actionedByName: string | null;
  /** Grand-total contribution (incl. VAT) — approval only. */
  grandDeltaPence: number;
  contractGrandTotalPence: number;
  jobId: string;
}

async function stampShareLink(
  shareLinkId: string | null | undefined,
  data: {
    acceptedAt?: Date | null;
    acceptedByName?: string | null;
    acceptedByIp?: string | null;
    acceptedByUA?: string | null;
    declinedAt?: Date | null;
    declineReason?: string | null;
  },
): Promise<void> {
  if (!shareLinkId) return;
  await db.shareLink.update({ where: { id: shareLinkId }, data });
}

async function notifyOwnerVariationAction(
  businessId: string,
  type: (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES],
  title: string,
  body: string,
  jobId: string,
): Promise<void> {
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { ownerId: true },
  });
  if (!business) return;
  await notifyAssignedUser({
    userId: business.ownerId,
    businessId,
    actorId: null, // customer action — no internal actor
    type,
    title,
    body,
    resourceType: "job",
    resourceId: jobId,
  });
}

interface ActionContext {
  source: "share" | "owner";
  actorId: string | null;
  shareLinkId?: string | null;
}

/** APPROVED — claim the variation, snapshot a revision, append the line item,
 *  recompute totals. Runs in ONE transaction: a concurrent second approval
 *  loses the status claim and rolls back before any money moves. */
export async function approveVariation(
  businessId: string,
  variationId: string,
  input: VariationActionorInput,
  ctx: ActionContext,
): Promise<VariationActionResult> {
  const name = input.name.trim();
  if (!name) throw new ApiError("Name is required to accept.", 400);

  const business = await loadBusinessContext(businessId);
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const variation = await tx.jobVariation.findFirst({
      where: { id: variationId, businessId },
    });
    if (!variation) throw new ApiError("Variation not found", 404);
    assertVariationActionable(variation, "approve");

    // 1. Claim first: only a SENT variation can be approved (race-safe).
    const claimed = await tx.jobVariation.updateMany({
      where: { id: variationId, businessId, status: "SENT" },
      data: {
        status: "APPROVED",
        acceptedAt: now,
        acceptedByName: name,
        acceptedByIp: input.ipAddress ?? null,
        acceptedByUa: input.userAgent ?? null,
      },
    });
    if (claimed.count === 0) {
      throw new ApiError("This variation has already been actioned.", 409);
    }

    // 2. Resolve the job + quotation (tenant-scoped inside the tx).
    const job = await tx.jobCosting.findFirst({
      where: { id: variation.jobId, businessId },
      select: { id: true, quotationId: true, organizationId: true },
    });
    if (!job) throw new ApiError("Job not found", 404);
    const preQuote = await tx.quotation.findFirst({
      where: { id: job.quotationId, businessId },
      include: QUOTE_INCLUDE,
    });
    if (!preQuote) throw new ApiError("Quotation not found", 404);

    // 3. Project the exact figures the customer is being bound to (same engine,
    //    same mapping as the writer below — see src/server/quote-calc.ts).
    const projected = projectVariationForQuote(preQuote, { ...variation, status: "SENT" });
    const before = {
      grandTotalPence: toNum(preQuote.grandTotalPence) ?? 0,
      netSubtotalPence: toNum(preQuote.netSubtotalPence) ?? 0,
      vatAmountPence: toNum(preQuote.vatAmountPence) ?? 0,
    };

    // 4. Lock the quote row + consume a revision snapshot (lock order matches
    //    updateQuote/snapshotRevision: quote row BEFORE QuotationRevision).
    const revisionActorId = ctx.actorId ?? business.ownerId;
    const locked = await tx.quotation.update({
      where: { id: preQuote.id },
      data: { revision: { increment: 1 }, updatedByUser: { connect: { id: revisionActorId } } },
      select: { revision: true },
    });
    await tx.quotationRevision.create({
      data: {
        quotationId: preQuote.id,
        revisionNumber: locked.revision - 1,
        createdById: revisionActorId,
        dataJson: JSON.stringify({
          kind: "variation",
          variationId: variation.id,
          title: variation.title,
          description: variation.description,
          category: variation.category,
          amountPence: Number(variation.amountPence),
          approvedByName: name,
          source: ctx.source,
          before,
          projected: {
            netDeltaPence: projected.netDeltaPence,
            vatDeltaPence: projected.vatDeltaPence,
            grandDeltaPence: projected.grandDeltaPence,
            afterGrandTotalPence: projected.afterGrandTotalPence,
          },
        }),
      },
    });

    // 5. Append the agreed amount as ONE confirmed quotation line item.
    const sortCount = await tx.quotationLineItem.count({ where: { quotationId: preQuote.id } });
    const line = await tx.quotationLineItem.create({
      data: {
        quotationId: preQuote.id,
        category: variation.category,
        description: variationLineDescription(variation.title),
        quantity: 1,
        unit: "",
        unitCostPence: variation.amountPence,
        labourHours: null,
        labourRatePencePerHour: null,
        markupBp: null,
        sortOrder: sortCount,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        attributesJson: null,
      },
    });

    // 6. Recompute EVERY stored money column via the integer engine.
    const withItems = await tx.quotation.findFirst({
      where: { id: preQuote.id },
      include: QUOTE_INCLUDE,
    });
    if (!withItems) throw new ApiError("Quotation not found", 404);
    const afterQuote = await applyTotals(tx, preQuote.id, withItems);

    // 7. Link the line + consumed revision onto the variation (audit trail).
    await tx.jobVariation.update({
      where: { id: variation.id },
      data: { quotationLineItemId: line.id, revisionNumber: locked.revision - 1 },
    });

    await txActivity(tx, {
      businessId,
      organizationId: job.organizationId,
      jobId: job.id,
      type: "VARIATION_APPROVED",
      actorId: ctx.actorId,
      body: `Approved by ${name}: ${variation.title} (+${formatPenceAsGBP(projected.grandDeltaPence)})`,
      metadata: {
        variationId: variation.id,
        amountPence: Number(variation.amountPence),
        grandDeltaPence: projected.grandDeltaPence,
        source: ctx.source,
      },
    });

    return {
      variationId: variation.id,
      jobId: job.id as string,
      grandDeltaPence: projected.grandDeltaPence,
      contractGrandTotalPence: toNum(afterQuote.grandTotalPence) ?? 0,
    };
  });

  // Post-transaction: link stamp, audit, owner notification, webhook.
  await stampShareLink(ctx.shareLinkId, {
    acceptedAt: now,
    acceptedByName: name,
    acceptedByIp: input.ipAddress ?? null,
    acceptedByUA: input.userAgent ?? null,
  });

  await writeAudit({
    action: ctx.source === "share" ? "variation.approved_by_customer" : "variation.approved_in_person",
    userId: ctx.actorId,
    businessId,
    metadata: {
      variationId: result.variationId,
      jobId: result.jobId,
      acceptedByName: name,
      grandDeltaPence: result.grandDeltaPence,
      source: ctx.source,
    },
    ip: input.ipAddress ?? null,
  });

  if (ctx.source === "share") {
    // Customer actioned via link — tell the business owner (best-effort).
    void notifyOwnerVariationAction(
      businessId,
      NOTIFICATION_TYPES.VARIATION_APPROVED,
      "Variation approved",
      `${name} approved "${result.variationId}" — contract +${formatPenceAsGBP(result.grandDeltaPence)}`,
      result.jobId,
    ).catch((e) =>
      log("warn", "fire_and_forget.variation_approved_notification_failed", {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  dispatchWebhookEvent(businessId, "variation.approved", result.variationId).catch(() => {});

  log("info", "variations.approved", {
    variationId: result.variationId,
    source: ctx.source,
    grandDeltaPence: result.grandDeltaPence,
  });

  return {
    ...result,
    status: "APPROVED",
    actionedAt: now,
    actionedByName: name,
  };
}

/** DECLINED — claim only; no revision, no line item, no cost row. */
export async function declineVariation(
  businessId: string,
  variationId: string,
  input: VariationDeclineInput,
  ctx: ActionContext,
): Promise<VariationActionResult> {
  const name = input.name?.trim() || null;
  const reason = input.reason?.trim() || null;
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const variation = await tx.jobVariation.findFirst({
      where: { id: variationId, businessId },
    });
    if (!variation) throw new ApiError("Variation not found", 404);
    assertVariationActionable(variation, "decline");

    const job = await tx.jobCosting.findFirst({
      where: { id: variation.jobId, businessId },
      select: { id: true, quotationId: true, organizationId: true },
    });
    if (!job) throw new ApiError("Job not found", 404);
    const quote = await tx.quotation.findFirst({
      where: { id: job.quotationId, businessId },
      include: QUOTE_INCLUDE,
    });
    if (!quote) throw new ApiError("Quotation not found", 404);
    const projected = projectVariationForQuote(quote, { ...variation, status: "DECLINED" });

    const claimed = await tx.jobVariation.updateMany({
      where: { id: variationId, businessId, status: "SENT" },
      data: {
        status: "DECLINED",
        declinedAt: now,
        declineReason: reason,
        acceptedByName: name,
        acceptedByIp: input.ipAddress ?? null,
        acceptedByUa: input.userAgent ?? null,
      },
    });
    if (claimed.count === 0) {
      throw new ApiError("This variation has already been actioned.", 409);
    }

    await txActivity(tx, {
      businessId,
      organizationId: job.organizationId,
      jobId: job.id,
      type: "VARIATION_DECLINED",
      actorId: ctx.actorId,
      body: `Declined${name ? ` by ${name}` : ""}: ${variation.title}${reason ? ` — ${reason}` : ""}`,
      metadata: { variationId: variation.id, amountPence: Number(variation.amountPence), reason },
    });

    return {
      variationId: variation.id,
      jobId: job.id as string,
      grandDeltaPence: projected.grandDeltaPence,
      contractGrandTotalPence: toNum(quote.grandTotalPence) ?? 0,
    };
  });

  await stampShareLink(ctx.shareLinkId, {
    declinedAt: now,
    declineReason: reason,
    acceptedByName: name,
    acceptedByIp: input.ipAddress ?? null,
    acceptedByUA: input.userAgent ?? null,
  });

  await writeAudit({
    action: ctx.source === "share" ? "variation.declined_by_customer" : "variation.declined_by_owner",
    userId: ctx.actorId,
    businessId,
    metadata: {
      variationId: result.variationId,
      jobId: result.jobId,
      declinedByName: name,
      declineReason: reason,
      source: ctx.source,
    },
    ip: input.ipAddress ?? null,
  });

  if (ctx.source === "share") {
    void notifyOwnerVariationAction(
      businessId,
      NOTIFICATION_TYPES.VARIATION_DECLINED,
      "Variation declined",
      `${name ? `${name} declined` : "The customer declined"} "${result.variationId}"${reason ? `: ${reason}` : ""}`,
      result.jobId,
    ).catch((e) =>
      log("warn", "fire_and_forget.variation_declined_notification_failed", {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  dispatchWebhookEvent(businessId, "variation.declined", result.variationId).catch(() => {});

  log("info", "variations.declined", {
    variationId: result.variationId,
    source: ctx.source,
    hasReason: Boolean(reason),
  });

  return {
    ...result,
    status: "DECLINED",
    actionedAt: now,
    actionedByName: name,
  };
}

// ---------------------------------------------------------------------------
// Share-link callers (token IS the capability) — dispatched from
// /api/share/[token]/accept|decline alongside the quotation paths.
// ---------------------------------------------------------------------------

async function resolveVariationShareToken(token: string): Promise<{
  businessId: string;
  variationId: string;
  shareLinkId: string;
}> {
  const link = await getShareLink(token);
  if (link.documentType !== "VARIATION") {
    throw new ApiError("This link is not for a variation.", 400);
  }
  if (!link.variationId) throw new ApiError("Invalid share link", 400);
  return { businessId: link.businessId, variationId: link.variationId, shareLinkId: link.id };
}

export async function acceptVariationViaShare(
  token: string,
  input: { name: string; ipAddress?: string | null; userAgent?: string | null },
): Promise<VariationActionResult> {
  const ctx = await resolveVariationShareToken(token);
  return approveVariation(
    ctx.businessId,
    ctx.variationId,
    { name: input.name, ipAddress: input.ipAddress, userAgent: input.userAgent },
    { source: "share", actorId: null, shareLinkId: ctx.shareLinkId },
  );
}

export async function declineVariationViaShare(
  token: string,
  input: { name?: string; reason?: string; ipAddress?: string | null; userAgent?: string | null },
): Promise<VariationActionResult> {
  const ctx = await resolveVariationShareToken(token);
  return declineVariation(
    ctx.businessId,
    ctx.variationId,
    { name: input.name, reason: input.reason, ipAddress: input.ipAddress, userAgent: input.userAgent },
    { source: "share", actorId: null, shareLinkId: ctx.shareLinkId },
  );
}
