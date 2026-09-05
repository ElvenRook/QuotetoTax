import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessWithSettings } from "@/server/businesses";
import { billToSnapshot, type BillToClientSource } from "@/server/invoices";
import { renderQuoteNumber } from "@/lib/calc/numbering";
import { retainUntilFor } from "@/lib/retention";
import type { Prisma, RecurringFrequency, RecurringInvoiceStatus, LineItemCategory } from "@prisma/client";

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export interface RecurringInvoiceDto {
  id: string;
  businessId: string;
  clientId: string | null;
  title: string;
  description: string;
  currency: string;
  isCisReverseCharge: boolean;
  cisDeductionRate: number;
  frequency: RecurringFrequency;
  interval: number;
  dayOfMonth: number | null;
  startAt: string;
  endAfterCount: number | null;
  endAt: string | null;
  generatedCount: number;
  status: RecurringInvoiceStatus;
  cancelledAt: string | null;
  cancelledReason: string | null;
  pausedAt: string | null;
  nextRunAt: string;
  lastRunAt: string | null;
  remindDaysBefore: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  client: { id: string; name: string; companyName: string | null; email: string | null } | null;
  lineItems: RecurringInvoiceLineItemDto[];
  _count?: { generatedInvoices: number };
}

export interface RecurringInvoiceLineItemDto {
  id: string;
  category: LineItemCategory;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  vatRateBp: number;
  attributesJson: string | null;
  sortOrder: number;
}

export interface RecurringInvoiceLineItemInput {
  category?: LineItemCategory;
  description: string;
  quantity: number;
  unit?: string;
  unitCostPence?: number | null;
  labourHours?: number | null;
  labourRatePencePerHour?: number | null;
  markupBp?: number | null;
  vatRateBp?: number;
  attributesJson?: string | null;
}

export interface RecurringInvoiceListOptions {
  q?: string;
  status?: RecurringInvoiceStatus;
  page?: number;
  limit?: number;
}

// ----------------------------------------------------------------------------
// Serialization
// ----------------------------------------------------------------------------

const RECURRING_INCLUDE = {
  client: { select: { id: true, name: true, companyName: true, email: true } },
  lineItems: { orderBy: { sortOrder: "asc" as const } },
  _count: { select: { generatedInvoices: true } },
} as const;

type RecurringRow = Prisma.RecurringInvoiceGetPayload<{ include: typeof RECURRING_INCLUDE }>;

function iso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isoDateTime(d: Date): string {
  return d.toISOString();
}

function serializeRecurringInvoice(row: RecurringRow): RecurringInvoiceDto {
  return {
    id: row.id,
    businessId: row.businessId,
    clientId: row.clientId,
    title: row.title,
    description: row.description,
    currency: row.currency,
    isCisReverseCharge: row.isCisReverseCharge,
    cisDeductionRate: row.cisDeductionRate,
    frequency: row.frequency,
    interval: row.interval,
    dayOfMonth: row.dayOfMonth,
    startAt: iso(row.startAt),
    endAfterCount: row.endAfterCount,
    endAt: row.endAt ? iso(row.endAt) : null,
    generatedCount: row.generatedCount,
    status: row.status,
    cancelledAt: row.cancelledAt ? isoDateTime(row.cancelledAt) : null,
    cancelledReason: row.cancelledReason,
    pausedAt: row.pausedAt ? isoDateTime(row.pausedAt) : null,
    nextRunAt: isoDateTime(row.nextRunAt),
    lastRunAt: row.lastRunAt ? isoDateTime(row.lastRunAt) : null,
    remindDaysBefore: row.remindDaysBefore,
    createdById: row.createdById,
    createdAt: isoDateTime(row.createdAt),
    updatedAt: isoDateTime(row.updatedAt),
    client: row.client,
    lineItems: row.lineItems.map((li) => ({
      id: li.id,
      category: li.category,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
      labourHours: li.labourHours,
      labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
      markupBp: li.markupBp,
      vatRateBp: li.vatRateBp,
      attributesJson: li.attributesJson,
      sortOrder: li.sortOrder,
    })),
    _count: row._count,
  };
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

async function resolveBusiness(ownerId: string) {
  const biz = await getBusinessWithSettings(ownerId);
  if (!biz || !biz.settings) throw new ApiError("No business profile found", 404);
  return { businessId: biz.id, settings: biz.settings };
}

async function tenantId(ownerId: string): Promise<string> {
  const { businessId } = await resolveBusiness(ownerId);
  return businessId;
}

/** Compute the next run date from a given date and frequency. */
export function computeNextRunAt(frequency: RecurringFrequency, interval: number, dayOfMonth: number | null, from: Date): Date {
  const next = new Date(from);
  switch (frequency) {
    case "WEEKLY":
      next.setDate(next.getDate() + 7 * interval);
      break;
    case "MONTHLY": {
      next.setMonth(next.getMonth() + interval);
      if (dayOfMonth !== null) {
        next.setDate(Math.min(dayOfMonth, 28));
      }
      break;
    }
    case "QUARTERLY": {
      next.setMonth(next.getMonth() + 3 * interval);
      if (dayOfMonth !== null) {
        next.setDate(Math.min(dayOfMonth, 28));
      }
      break;
    }
    case "ANNUALLY": {
      next.setFullYear(next.getFullYear() + interval);
      if (dayOfMonth !== null) {
        next.setDate(Math.min(dayOfMonth, 28));
      }
      break;
    }
  }
  next.setHours(0, 0, 0, 0);
  return next;
}

// ----------------------------------------------------------------------------
// CRUD
// ----------------------------------------------------------------------------

export async function createRecurringInvoice(
  ownerId: string,
  input: {
    clientId?: string | null;
    title: string;
    description?: string;
    isCisReverseCharge?: boolean;
    cisDeductionRate?: number;
    frequency: RecurringFrequency;
    interval?: number;
    dayOfMonth?: number | null;
    startAt: string;
    endAfterCount?: number | null;
    endAt?: string | null;
    remindDaysBefore?: number;
    lineItems?: RecurringInvoiceLineItemInput[];
  },
): Promise<RecurringInvoiceDto> {
  const { businessId, settings } = await resolveBusiness(ownerId);
  return db.$transaction(async (tx) => {
    const clientId = input.clientId ?? null;
    if (clientId) {
      const client = await tx.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
      if (!client) throw new ApiError("Client not found", 404);
    }

    const startAt = new Date(input.startAt);
    if (Number.isNaN(startAt.getTime())) throw new ApiError("Invalid start date", 400);
    const interval = Math.max(input.interval ?? 1, 1);
    const dayOfMonth = input.dayOfMonth ?? null;
    if (dayOfMonth !== null && (dayOfMonth < 1 || dayOfMonth > 28)) throw new ApiError("Day of month must be 1-28", 400);

    const nextRunAt = computeNextRunAt(input.frequency, interval, dayOfMonth, startAt);

    const recurring = await tx.recurringInvoice.create({
      data: {
        businessId,
        clientId,
        title: input.title.trim(),
        description: input.description ?? "",
        currency: settings.currency,
        isCisReverseCharge: input.isCisReverseCharge ?? false,
        cisDeductionRate: input.cisDeductionRate ?? settings.vatRateBp,
        frequency: input.frequency,
        interval,
        dayOfMonth,
        startAt,
        endAfterCount: input.endAfterCount ?? null,
        endAt: input.endAt ? new Date(input.endAt) : null,
        remindDaysBefore: input.remindDaysBefore ?? settings.recurringInvoiceRemindDays,
        nextRunAt,
        createdById: ownerId,
        lineItems: {
          create: (input.lineItems ?? []).map((li, i) => ({
            category: li.category ?? "OTHER",
            description: li.description,
            quantity: li.quantity ?? 1,
            unit: li.unit ?? "",
            unitCostPence: li.unitCostPence != null ? BigInt(li.unitCostPence) : null,
            labourHours: li.labourHours ?? null,
            labourRatePencePerHour: li.labourRatePencePerHour != null ? BigInt(li.labourRatePencePerHour) : null,
            markupBp: li.markupBp ?? null,
            vatRateBp: li.vatRateBp ?? settings.vatRateBp,
            attributesJson: li.attributesJson ?? null,
            sortOrder: i,
          })),
        },
      },
      include: RECURRING_INCLUDE,
    });

    return serializeRecurringInvoice(recurring);
  });
}

export async function updateRecurringInvoice(
  ownerId: string,
  id: string,
  patch: {
    title?: string;
    description?: string;
    clientId?: string | null;
    isCisReverseCharge?: boolean;
    cisDeductionRate?: number;
    frequency?: RecurringFrequency;
    interval?: number;
    dayOfMonth?: number | null;
    endAfterCount?: number | null;
    endAt?: string | null;
    remindDaysBefore?: number;
  },
): Promise<RecurringInvoiceDto> {
  const businessId = await tenantId(ownerId);
  return db.$transaction(async (tx) => {
    const existing = await tx.recurringInvoice.findFirst({ where: { id, businessId } });
    if (!existing) throw new ApiError("Recurring invoice not found", 404);
    if (existing.status !== "ACTIVE" && existing.status !== "PAUSED") {
      throw new ApiError("Only active or paused recurring invoices can be edited.", 409);
    }

    const data: Prisma.RecurringInvoiceUpdateInput = {};
    if (patch.title !== undefined) data.title = patch.title.trim();
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.clientId !== undefined) {
      data.client = patch.clientId ? { connect: { id: patch.clientId } } : { disconnect: true };
    }
    if (patch.isCisReverseCharge !== undefined) data.isCisReverseCharge = patch.isCisReverseCharge;
    if (patch.cisDeductionRate !== undefined) data.cisDeductionRate = patch.cisDeductionRate;
    if (patch.frequency !== undefined) data.frequency = patch.frequency;
    if (patch.interval !== undefined) data.interval = Math.max(patch.interval, 1);
    if (patch.dayOfMonth !== undefined) {
      if (patch.dayOfMonth !== null && (patch.dayOfMonth < 1 || patch.dayOfMonth > 28)) {
        throw new ApiError("Day of month must be 1-28", 400);
      }
      data.dayOfMonth = patch.dayOfMonth;
    }
    if (patch.endAfterCount !== undefined) data.endAfterCount = patch.endAfterCount;
    if (patch.endAt !== undefined) data.endAt = patch.endAt ? new Date(patch.endAt) : null;
    if (patch.remindDaysBefore !== undefined) data.remindDaysBefore = Math.max(patch.remindDaysBefore, 0);

    // Recompute nextRunAt if schedule changed
    if (patch.frequency !== undefined || patch.interval !== undefined || patch.dayOfMonth !== undefined) {
      const freq = patch.frequency ?? existing.frequency;
      const inter = patch.interval ?? existing.interval;
      const dom = patch.dayOfMonth !== undefined ? patch.dayOfMonth : existing.dayOfMonth;
      data.nextRunAt = computeNextRunAt(freq, inter, dom, existing.startAt);
    }

    const updated = await tx.recurringInvoice.update({
      where: { id },
      data,
      include: RECURRING_INCLUDE,
    });
    return serializeRecurringInvoice(updated);
  });
}

export async function pauseRecurringInvoice(ownerId: string, id: string): Promise<RecurringInvoiceDto> {
  const businessId = await tenantId(ownerId);
  const existing = await db.recurringInvoice.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Recurring invoice not found", 404);
  if (existing.status !== "ACTIVE") throw new ApiError("Only active recurring invoices can be paused.", 409);

  const updated = await db.recurringInvoice.update({
    where: { id },
    data: { status: "PAUSED", pausedAt: new Date() },
    include: RECURRING_INCLUDE,
  });
  return serializeRecurringInvoice(updated);
}

export async function resumeRecurringInvoice(ownerId: string, id: string): Promise<RecurringInvoiceDto> {
  const businessId = await tenantId(ownerId);
  const existing = await db.recurringInvoice.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Recurring invoice not found", 404);
  if (existing.status !== "PAUSED") throw new ApiError("Only paused recurring invoices can be resumed.", 409);

  // Recompute nextRunAt from today
  const nextRunAt = computeNextRunAt(existing.frequency, existing.interval, existing.dayOfMonth, new Date());

  const updated = await db.recurringInvoice.update({
    where: { id },
    data: { status: "ACTIVE", pausedAt: null, nextRunAt },
    include: RECURRING_INCLUDE,
  });
  return serializeRecurringInvoice(updated);
}

export async function cancelRecurringInvoice(
  ownerId: string,
  id: string,
  reason?: string,
): Promise<RecurringInvoiceDto> {
  const businessId = await tenantId(ownerId);
  const existing = await db.recurringInvoice.findFirst({ where: { id, businessId } });
  if (!existing) throw new ApiError("Recurring invoice not found", 404);
  if (existing.status === "CANCELLED") throw new ApiError("Already cancelled.", 409);

  const updated = await db.recurringInvoice.update({
    where: { id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelledReason: reason?.trim() || null,
    },
    include: RECURRING_INCLUDE,
  });
  return serializeRecurringInvoice(updated);
}

// ----------------------------------------------------------------------------
// Retrieval / listing
// ----------------------------------------------------------------------------

export async function getRecurringInvoice(ownerId: string, id: string): Promise<RecurringInvoiceDto> {
  const businessId = await tenantId(ownerId);
  const row = await db.recurringInvoice.findFirst({ where: { id, businessId }, include: RECURRING_INCLUDE });
  if (!row) throw new ApiError("Recurring invoice not found", 404);
  return serializeRecurringInvoice(row);
}

export async function listRecurringInvoices(
  ownerId: string,
  opts: RecurringInvoiceListOptions = {},
): Promise<{ items: RecurringInvoiceDto[]; total: number; page: number; limit: number }> {
  const businessId = await tenantId(ownerId);
  const page = Math.max(opts.page ?? 1, 1);
  const limit = Math.min(opts.limit ?? 20, 100);

  const where: Prisma.RecurringInvoiceWhereInput = {
    businessId,
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q
      ? {
          OR: [
            { title: { contains: opts.q } },
            { client: { is: { name: { contains: opts.q } } } },
            { client: { is: { companyName: { contains: opts.q } } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.recurringInvoice.findMany({
      where,
      orderBy: { nextRunAt: "asc" },
      skip: (page - 1) * limit,
      take: limit,
      include: RECURRING_INCLUDE,
    }),
    db.recurringInvoice.count({ where }),
  ]);

  return { items: items.map(serializeRecurringInvoice), total, page, limit };
}

// ----------------------------------------------------------------------------
// Sweep — failsafe reminder + generation queue
// ----------------------------------------------------------------------------

export interface UpcomingRecurring {
  id: string;
  title: string;
  clientName: string | null;
  frequency: RecurringFrequency;
  nextRunAt: string;
  lineItems: { description: string; unitCostPence: number | null }[];
  remindDaysBefore: number;
}

/**
 * Lazy sweep — called on dashboard load / API call.
 * 1. Creates calendar reminder events for upcoming recurring invoices.
 * 2. Returns ACTIVE recurrings that are due for generation (nextRunAt <= now).
 * 3. Returns recurrings in the reminder window (nextRunAt within remindDaysBefore).
 */
export async function sweepRecurringInvoices(ownerId: string) {
  const businessId = await tenantId(ownerId);
  const now = new Date();

  // Find recurrings that need a reminder (nextRunAt within remindDaysBefore, but not yet due)
  const remindWindow = new Date(now);
  remindWindow.setDate(remindWindow.getDate() + 30); // look 30 days ahead for reminders

  const upcoming = await db.recurringInvoice.findMany({
    where: {
      businessId,
      status: "ACTIVE",
      nextRunAt: { lte: remindWindow },
    },
    orderBy: { nextRunAt: "asc" },
    include: {
      client: { select: { name: true, companyName: true } },
      lineItems: { select: { description: true, unitCostPence: true } },
    },
  });

  // Create calendar reminders for recurrings approaching their next run
  for (const r of upcoming) {
    const remindAt = new Date(r.nextRunAt);
    remindAt.setDate(remindAt.getDate() - r.remindDaysBefore);

    if (remindAt <= now && r.nextRunAt > now) {
      // Check if a reminder event already exists for this recurring on this date
      const nextRunDate = r.nextRunAt.toISOString().substring(0, 10);
      // Use local midnight to match calendar query semantics (parseISODate creates local midnight)
      const [y, m, d] = nextRunDate.split("-").map(Number);
      const localMidnight = new Date(y, m - 1, d);
      const localEndOfDay = new Date(y, m - 1, d, 23, 59, 59);
      const existingEvent = await db.calendarEvent.findFirst({
        where: {
          businessId,
          title: `[Recurring] ${r.title}`,
          date: { gte: localMidnight, lte: localEndOfDay },
        },
      });

      if (!existingEvent) {
        await db.calendarEvent.create({
          data: {
            businessId,
            title: `[Recurring] ${r.title}`,
            date: localMidnight,
            notes: `Upcoming recurring invoice for ${r.client?.companyName || r.client?.name || "client"}. Review or cancel before generation.`,
          },
        });
      }
    }
  }

  // Split into "due now" and "upcoming reminder"
  const dueNow: UpcomingRecurring[] = [];
  const upcomingReminders: UpcomingRecurring[] = [];

  for (const r of upcoming) {
    const item: UpcomingRecurring = {
      id: r.id,
      title: r.title,
      clientName: r.client?.companyName || r.client?.name || null,
      frequency: r.frequency,
      nextRunAt: r.nextRunAt.toISOString(),
      lineItems: r.lineItems.map((li) => ({
        description: li.description,
        unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
      })),
      remindDaysBefore: r.remindDaysBefore,
    };

    if (new Date(r.nextRunAt) <= now) {
      dueNow.push(item);
    } else {
      upcomingReminders.push(item);
    }
  }

  return { dueNow, upcomingReminders };
}

// ----------------------------------------------------------------------------
// Generate invoice from recurring template
// ----------------------------------------------------------------------------

export async function generateInvoiceFromRecurring(
  ownerId: string,
  recurringId: string,
): Promise<{ invoiceId: string; invoiceNumber: string }> {
  const { businessId, settings } = await resolveBusiness(ownerId);
  return db.$transaction(async (tx) => {
    const recurring = await tx.recurringInvoice.findFirst({
      where: { id: recurringId, businessId },
      include: { lineItems: { orderBy: { sortOrder: "asc" } } },
    });
    if (!recurring) throw new ApiError("Recurring invoice not found", 404);
    if (recurring.status !== "ACTIVE") throw new ApiError("Only active recurring invoices can generate invoices.", 409);

    // Resolve client
    const client = recurring.clientId
      ? await tx.client.findFirst({ where: { id: recurring.clientId, businessId, deletedAt: null } })
      : null;
    const billTo = client ? billToSnapshot(client as BillToClientSource) : null;

    const now = new Date();
    const invoiceNumber = await nextInvoiceNumber(tx, businessId, settings.invoiceNumberFormat, now);
    const paymentDueDays = settings.defaultInvoicePaymentDays;

    // Create invoice from template
    const invoice = await tx.invoice.create({
      data: {
        businessId,
        clientId: recurring.clientId,
        generatedFromRecurringId: recurring.id,
        invoiceNumber,
        title: recurring.title,
        description: recurring.description,
        currency: recurring.currency,
        clientIsBusiness: Boolean(client?.companyName),
        isVatRegistered: settings.isVatRegistered,
        vatNumber: settings.isVatRegistered ? settings.vatNumber : null,
        ...(billTo ?? {}),
        vatRateBp: settings.vatRateBp,
        isCisReverseCharge: recurring.isCisReverseCharge,
        cisDeductionRate: recurring.cisDeductionRate,
        statutoryInterestBaseRateBp: settings.statutoryInterestBaseRateBp,
        paymentTerms: settings.defaultInvoicePaymentTerms,
        paymentDueDays,
        revision: 1,
        createdById: ownerId,
        retainedUntil: retainUntilFor(now, 6),
      },
    });

    // Copy line items from template
    const lineItems = recurring.lineItems.map((li, i) => ({
      invoiceId: invoice.id,
      category: li.category,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence,
      labourHours: li.labourHours,
      labourRatePencePerHour: li.labourRatePencePerHour,
      markupBp: li.markupBp,
      vatRateBp: li.vatRateBp,
      attributesJson: li.attributesJson,
      sortOrder: i,
      isManual: true,
      isAiSuggested: false,
      isConfirmed: true,
    }));

    if (lineItems.length > 0) {
      await tx.invoiceLineItem.createMany({ data: lineItems });
    }

    // Compute totals
    const { computeInvoiceTotals } = await import("@/server/invoices");
    const totals = computeInvoiceTotals(
      recurring.lineItems.map((li) => ({
        quantity: li.quantity,
        unitCostPence: li.unitCostPence !== null ? Number(li.unitCostPence) : null,
        labourHours: li.labourHours,
        labourRatePencePerHour: li.labourRatePencePerHour !== null ? Number(li.labourRatePencePerHour) : null,
        vatRateBp: li.vatRateBp,
      })),
      { vatRateBp: settings.vatRateBp, isCisReverseCharge: recurring.isCisReverseCharge },
    );

    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        netSubtotalPence: BigInt(totals.netSubtotalPence),
        vatAmountPence: BigInt(totals.vatAmountPence),
        grandTotalPence: BigInt(totals.grandTotalPence),
        cisVatWouldHaveBeenPence: totals.cisVatWouldHaveBeenPence === null ? null : BigInt(totals.cisVatWouldHaveBeenPence),
        isComputed: true,
      },
    });

    // Update recurring: bump count, lastRunAt, nextRunAt
    const newCount = recurring.generatedCount + 1;
    const updateData: Prisma.RecurringInvoiceUpdateInput = {
      generatedCount: newCount,
      lastRunAt: now,
      nextRunAt: computeNextRunAt(recurring.frequency, recurring.interval, recurring.dayOfMonth, now),
    };

    // Check if we've hit the end conditions
    const hitCountLimit = recurring.endAfterCount !== null && newCount >= recurring.endAfterCount;
    const hitDateLimit = recurring.endAt !== null && now >= recurring.endAt;

    if (hitCountLimit || hitDateLimit) {
      updateData.status = "COMPLETED";
    }

    await tx.recurringInvoice.update({ where: { id: recurringId }, data: updateData });

    return { invoiceId: invoice.id, invoiceNumber };
  });
}

// ----------------------------------------------------------------------------
// Invoice number allocation (reuse pattern from invoices.ts)
// ----------------------------------------------------------------------------

async function nextInvoiceNumber(tx: Prisma.TransactionClient, businessId: string, format: string, now: Date) {
  const business = await tx.business.findUnique({ where: { id: businessId } });
  if (!business) throw new ApiError("No business profile found", 404);
  const seq = business.invoiceSeq + 1;
  const invoiceNumber = renderQuoteNumber(format, seq, now);
  await tx.business.update({ where: { id: businessId }, data: { invoiceSeq: seq } });
  return invoiceNumber;
}
