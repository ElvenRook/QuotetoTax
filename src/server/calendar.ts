import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { parseISODate, toISODate } from "@/lib/format";
import { createNotification, NOTIFICATION_TYPES } from "@/server/notifications";
import { calendarTeamWhere, quotationTeamWhere } from "@/lib/team-scope";
import type { QuoteStatus, CalendarEventStatus } from "@prisma/client";

/**
 * Calendar DAO — combines custom events (CalendarEvent) with scheduled jobs
 * derived from Quotation start/completion dates. Every query is tenant-scoped.
 */

/** Valid status transitions — source status → allowed target statuses. */
const VALID_TRANSITIONS: Record<CalendarEventStatus, CalendarEventStatus[]> = {
  SCHEDULED: ["EN_ROUTE", "CANCELLED"],
  EN_ROUTE: ["ON_SITE", "CANCELLED"],
  ON_SITE: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: ["SCHEDULED"],
};

export function isValidTransition(from: CalendarEventStatus, to: CalendarEventStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export type CalendarItem =
  | {
      kind: "event";
      id: string;
      title: string;
      date: string;
      endDate?: string;
      notes?: string;
      status: CalendarEventStatus;
      estimatedDuration?: number | null;
      startTime?: string | null;
      location?: string | null;
      assignedToId?: string | null;
      assignedTo?: { id: string; name: string } | null;
      quotationId?: string | null;
    }
  | {
      kind: "job";
      quotationId: string;
      quoteNumber: string;
      title: string;
      status: QuoteStatus;
      clientName?: string;
      startDate?: string;
      completionDate?: string;
    };

const CALENDAR_JOB_STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED", "EXPIRED"];

export async function listCalendarItems(
  ownerId: string,
  businessId: string,
  from: string,
  to: string,
  teamId?: string | null,
): Promise<CalendarItem[]> {
  const fromDate = parseISODate(from);
  const toDate = parseISODate(to);
  if (!fromDate || !toDate) throw new ApiError("Invalid date range", 400);

  const [events, quotations] = await Promise.all([
    db.calendarEvent.findMany({
      where: {
        businessId,
        date: { gte: fromDate, lte: toDate },
        ...calendarTeamWhere(teamId ?? null),
      },
      include: { assignedTo: { select: { id: true, name: true } } },
      orderBy: { date: "asc" },
    }),
    db.quotation.findMany({
      where: {
        businessId,
        status: { in: CALENDAR_JOB_STATUSES },
        ...quotationTeamWhere(teamId ?? null),
        OR: [
          { startDate: { gte: fromDate, lte: toDate } },
          { completionDate: { gte: fromDate, lte: toDate } },
          { startDate: { lte: fromDate }, completionDate: { gte: toDate } },
        ],
      },
      include: { client: true },
      orderBy: { startDate: "asc" },
    }),
  ]);

  const items: CalendarItem[] = [
    ...events.map((e): CalendarItem => ({
      kind: "event",
      id: e.id,
      title: e.title,
      date: toISODate(e.date),
      ...(e.endDate ? { endDate: toISODate(e.endDate) } : {}),
      ...(e.notes ? { notes: e.notes } : {}),
      status: e.status,
      estimatedDuration: e.estimatedDuration,
      startTime: e.startTime?.toISOString() ?? null,
      location: e.location ?? null,
      assignedToId: e.assignedToId ?? null,
      assignedTo: e.assignedTo ?? null,
      quotationId: e.quotationId ?? null,
    })),
    ...quotations.flatMap((q): CalendarItem[] => {
      const base = {
        quotationId: q.id,
        quoteNumber: q.quoteNumber,
        title: q.title,
        status: q.status,
        ...(q.client?.name ? { clientName: q.client.name } : {}),
      };
      const out: CalendarItem[] = [];
      const start = q.startDate ? toISODate(q.startDate) : undefined;
      const completion = q.completionDate ? toISODate(q.completionDate) : undefined;

      if (start && completion && start !== completion) {
        // Job has both dates — emit start item (may or may not be in range)
        // and completion item if different
        const startInRange = start >= from && start <= to;
        const completionInRange = completion >= from && completion <= to;
        if (startInRange) {
          out.push({ ...base, kind: "job" as const, startDate: start, completionDate: completion });
        }
        if (completionInRange && !startInRange) {
          out.push({ ...base, kind: "job" as const, startDate: completion, completionDate: completion });
        }
        // Long-spanning job (start < from AND completion > to) — show on first visible day
        if (!startInRange && !completionInRange) {
          out.push({ ...base, kind: "job" as const, startDate: from, completionDate: to });
        }
      } else if (start) {
        // Start only or start == completion
        if (start >= from && start <= to) {
          out.push({ ...base, kind: "job" as const, startDate: start, ...(completion ? { completionDate: completion } : {}) });
        }
      } else if (completion) {
        // Completion only
        if (completion >= from && completion <= to) {
          out.push({ ...base, kind: "job" as const, startDate: completion, completionDate: completion });
        }
      }
      return out;
    }),
  ];

  return items;
}

export interface CalendarEventInput {
  title: string;
  date: string;
  endDate?: string | null;
  notes?: string | null;
  status?: CalendarEventStatus;
  estimatedDuration?: number | null;
  startTime?: string | null;
  location?: string | null;
  assignedToId?: string | null;
  quotationId?: string | null;
}

export async function createCalendarEvent(ownerId: string, businessId: string, data: CalendarEventInput) {
  const date = parseISODate(data.date);
  if (!date) throw new ApiError("Invalid date", 400);
  const endDate = data.endDate ? parseISODate(data.endDate) : null;
  if (data.endDate && !endDate) throw new ApiError("Invalid end date", 400);

  const startTime = data.startTime ? new Date(data.startTime) : null;

  let organizationId: string | null = null;
  if (data.assignedToId) {
    const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
    organizationId = biz?.organizationId ?? null;
    if (!organizationId) throw new ApiError("Assignee not found", 404);
    const member = await db.member.findFirst({
      where: { userId: data.assignedToId, organizationId },
    });
    if (!member) throw new ApiError("Assignee not found", 404);
  }
  if (data.quotationId) {
    const quotation = await db.quotation.findFirst({ where: { id: data.quotationId, businessId } });
    if (!quotation) throw new ApiError("Quotation not found", 404);
  }

  const event = await db.calendarEvent.create({
    data: {
      businessId,
      title: data.title,
      date,
      endDate,
      notes: data.notes?.trim() || null,
      status: data.status ?? "SCHEDULED",
      estimatedDuration: data.estimatedDuration ?? null,
      startTime,
      location: data.location?.trim() || null,
      createdById: ownerId,
      assignedToId: data.assignedToId || null,
      quotationId: data.quotationId || null,
    },
  });

  if (data.assignedToId && organizationId) {
    createNotification({
      userId: data.assignedToId,
      organizationId,
      businessId,
      actorId: ownerId,
      type: NOTIFICATION_TYPES.CALENDAR_EVENT_ASSIGNED,
      title: "Calendar event assigned to you",
      body: `"${data.title}" has been assigned to you.`,
      resourceType: "calendar",
      resourceId: event.id,
    });
  }

  return event;
}

export async function updateCalendarEvent(ownerId: string, businessId: string, eventId: string, data: Partial<CalendarEventInput>) {
  const existing = await db.calendarEvent.findFirst({ where: { id: eventId, businessId } });
  if (!existing) throw new ApiError("Event not found", 404);

  if (data.assignedToId) {
    const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
    if (!biz?.organizationId) throw new ApiError("Assignee not found", 404);
    const member = await db.member.findFirst({
      where: { userId: data.assignedToId, organizationId: biz.organizationId },
    });
    if (!member) throw new ApiError("Assignee not found", 404);
  }
  if (data.quotationId) {
    const quotation = await db.quotation.findFirst({ where: { id: data.quotationId, businessId } });
    if (!quotation) throw new ApiError("Quotation not found", 404);
  }

  const patch: Record<string, unknown> = {};
  if (data.title !== undefined) patch.title = data.title;
  if (data.date !== undefined) {
    const date = parseISODate(data.date);
    if (!date) throw new ApiError("Invalid date", 400);
    patch.date = date;
  }
  if (data.endDate !== undefined) {
    const endDate = data.endDate ? parseISODate(data.endDate) : null;
    if (data.endDate && !endDate) throw new ApiError("Invalid end date", 400);
    patch.endDate = endDate;
  }
  if (data.notes !== undefined) patch.notes = data.notes?.trim() || null;
  if (data.status !== undefined) patch.status = data.status;
  if (data.estimatedDuration !== undefined) patch.estimatedDuration = data.estimatedDuration ?? null;
  if (data.startTime !== undefined) patch.startTime = data.startTime ? new Date(data.startTime) : null;
  if (data.location !== undefined) patch.location = data.location?.trim() || null;
  if (data.assignedToId !== undefined) patch.assignedToId = data.assignedToId || null;
  if (data.quotationId !== undefined) patch.quotationId = data.quotationId || null;

  return db.calendarEvent.update({ where: { id: eventId }, data: patch });
}

/**
 * Update event status with transition validation and audit log.
 * Returns the updated event.
 */
export async function updateEventStatus(
  ownerId: string,
  businessId: string,
  eventId: string,
  newStatus: CalendarEventStatus,
) {
  const existing = await db.calendarEvent.findFirst({ where: { id: eventId, businessId } });
  if (!existing) throw new ApiError("Event not found", 404);

  if (!isValidTransition(existing.status, newStatus)) {
    throw new ApiError(`Cannot transition from ${existing.status} to ${newStatus}`, 400);
  }

  const [updated] = await db.$transaction([
    db.calendarEvent.update({ where: { id: eventId }, data: { status: newStatus } }),
    db.calendarEventStatusLog.create({
      data: {
        calendarEventId: eventId,
        status: newStatus,
        changedById: ownerId,
      },
    }),
  ]);

  // Notify relevant parties on completion — only org members (stale or
  // foreign assignedToId rows from before the M-02 fix are filtered out).
  if (newStatus === "COMPLETED") {
    const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
    if (biz?.organizationId) {
      const notifyIds = new Set<string>();
      if (existing.assignedToId && existing.assignedToId !== ownerId) notifyIds.add(existing.assignedToId);
      if (existing.createdById && existing.createdById !== ownerId) notifyIds.add(existing.createdById);

      if (notifyIds.size > 0) {
        const members = await db.member.findMany({
          where: { organizationId: biz.organizationId, userId: { in: [...notifyIds] } },
          select: { userId: true },
        });
        const allowed = new Set(members.map((m) => m.userId));

        for (const userId of notifyIds) {
          if (!allowed.has(userId)) continue;
          createNotification({
            userId,
            organizationId: biz.organizationId,
            businessId,
            actorId: ownerId,
            type: NOTIFICATION_TYPES.CALENDAR_EVENT_STATUS_CHANGED,
            title: `Event completed`,
            body: `"${existing.title}" has been marked as completed.`,
            resourceType: "calendar",
            resourceId: eventId,
          });
        }
      }
    }
  }

  return updated;
}

export async function deleteCalendarEvent(ownerId: string, businessId: string, eventId: string) {
  const existing = await db.calendarEvent.findFirst({ where: { id: eventId, businessId } });
  if (!existing) throw new ApiError("Event not found", 404);
  await db.calendarEvent.delete({ where: { id: eventId } });
}
