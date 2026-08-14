import { db } from "@/server/db";
import { ApiError } from "@/server/session";
import { getBusinessIdForOwner } from "@/server/businesses";
import { parseISODate, toISODate } from "@/lib/format";
import type { QuoteStatus } from "@prisma/client";

/**
 * Calendar DAO — combines custom events (CalendarEvent) with scheduled jobs
 * derived from Quotation start/completion dates. Every query is tenant-scoped.
 */

export type CalendarItem =
  | {
      kind: "event";
      id: string;
      title: string;
      date: string;
      endDate?: string;
      notes?: string;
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

async function bus(ownerId: string): Promise<string> {
  const id = await getBusinessIdForOwner(ownerId);
  if (!id) throw new ApiError("No business profile found", 404);
  return id;
}

const CALENDAR_JOB_STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED", "EXPIRED"];

export async function listCalendarItems(ownerId: string, from: string, to: string): Promise<CalendarItem[]> {
  const businessId = await bus(ownerId);
  const fromDate = parseISODate(from);
  const toDate = parseISODate(to);
  if (!fromDate || !toDate) throw new ApiError("Invalid date range", 400);

  const [events, quotations] = await Promise.all([
    db.calendarEvent.findMany({
      where: {
        businessId,
        date: { gte: fromDate, lte: toDate },
      },
      orderBy: { date: "asc" },
    }),
    db.quotation.findMany({
      where: {
        businessId,
        status: { in: CALENDAR_JOB_STATUSES },
        OR: [{ startDate: { gte: fromDate, lte: toDate } }, { completionDate: { gte: fromDate, lte: toDate } }],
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
      if (start) {
        out.push({ ...base, kind: "job" as const, startDate: start });
      }
      if (completion && completion !== start) {
        out.push({
          ...base,
          kind: "job" as const,
          completionDate: completion,
          // jobs shown on their start date unless only a completion date exists
          ...(start ? {} : { startDate: completion }),
        });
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
}

export async function createCalendarEvent(ownerId: string, data: CalendarEventInput) {
  const businessId = await bus(ownerId);
  const date = parseISODate(data.date);
  if (!date) throw new ApiError("Invalid date", 400);
  const endDate = data.endDate ? parseISODate(data.endDate) : null;
  if (data.endDate && !endDate) throw new ApiError("Invalid end date", 400);

  return db.calendarEvent.create({
    data: {
      businessId,
      title: data.title,
      date,
      endDate,
      notes: data.notes?.trim() || null,
    },
  });
}

export async function updateCalendarEvent(ownerId: string, eventId: string, data: Partial<CalendarEventInput>) {
  const businessId = await bus(ownerId);
  const existing = await db.calendarEvent.findFirst({ where: { id: eventId, businessId } });
  if (!existing) throw new ApiError("Event not found", 404);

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

  return db.calendarEvent.update({ where: { id: eventId }, data: patch });
}

export async function deleteCalendarEvent(ownerId: string, eventId: string) {
  const businessId = await bus(ownerId);
  const existing = await db.calendarEvent.findFirst({ where: { id: eventId, businessId } });
  if (!existing) throw new ApiError("Event not found", 404);
  await db.calendarEvent.delete({ where: { id: eventId } });
}
