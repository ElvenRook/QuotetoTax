import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate, parseTime, parseDurationToMinutes } from "@/lib/import-engine/dates";
import { validateStatus, CALENDAR_STATUSES } from "@/lib/import-engine/validators";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const calendarImportSchema = z.object({
  title: z.string().min(1, "Title is required"),
  date: z.string().min(1, "Date is required"),
  end_date: z.string().optional().default(""),
  start_time: z.string().optional().default(""),
  duration_minutes: z.string().optional().default(""),
  location: z.string().optional().default(""),
  status: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export type CalendarImportRow = z.infer<typeof calendarImportSchema>;

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface CalendarImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import calendar events from validated CSV rows.
 *
 * Deduplication: case-insensitive title + date match.
 * Creates events with optional time, duration, location, and notes.
 * Status defaults to SCHEDULED for imported events.
 */
export async function importCalendarEvents(
  businessId: string,
  rows: Record<string, string>[],
): Promise<CalendarImportResult> {
  // Resolve organizationId from business
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? "";

  // Load existing events for dedup (title + date)
  const existing = await db.calendarEvent.findMany({
    where: { businessId },
    select: { title: true, date: true },
  });
  const existingKeys = new Set(
    existing.map((e) => `${e.title.trim().toLowerCase()}|${e.date.toISOString().slice(0, 10)}`),
  );

  const toCreate: {
    businessId: string;
    organizationId: string | null;
    title: string;
    date: Date;
    endDate: Date | null;
    notes: string | null;
    status: "SCHEDULED" | "EN_ROUTE" | "ON_SITE" | "COMPLETED" | "CANCELLED";
    estimatedDuration: number | null;
    startTime: Date | null;
    location: string | null;
    createdById: string | null;
  }[] = [];

  let skippedExisting = 0;
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const parsed = calendarImportSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = parsed.data;

    // Parse event date
    const dateStr = parseDate(data.date);
    if (!dateStr) {
      errors.push({ row: rowNum, column: "date", message: `"${data.date}" is not a valid date`, value: data.date });
      continue;
    }
    const eventDate = new Date(dateStr + "T00:00:00Z");

    // Parse end date (optional)
    let endDate: Date | null = null;
    if (data.end_date) {
      const endDateStr = parseDate(data.end_date);
      if (!endDateStr) {
        errors.push({ row: rowNum, column: "end_date", message: `"${data.end_date}" is not a valid date`, value: data.end_date });
        continue;
      }
      endDate = new Date(endDateStr + "T00:00:00Z");
    }

    // Parse start time (optional) — store as a DateTime on the event date
    let startTime: Date | null = null;
    if (data.start_time) {
      const timeStr = parseTime(data.start_time);
      if (!timeStr) {
        errors.push({ row: rowNum, column: "start_time", message: `"${data.start_time}" is not a valid time (use HH:MM)`, value: data.start_time });
        continue;
      }
      // Combine date + time
      const [hours, minutes] = timeStr.split(":").map(Number);
      startTime = new Date(dateStr + "T00:00:00Z");
      startTime.setUTCHours(hours, minutes, 0, 0);
    }

    // Parse duration (optional)
    let estimatedDuration: number | null = null;
    if (data.duration_minutes) {
      const duration = parseDurationToMinutes(data.duration_minutes);
      if (duration === null) {
        errors.push({ row: rowNum, column: "duration_minutes", message: `"${data.duration_minutes}" is not a valid duration`, value: data.duration_minutes });
        continue;
      }
      estimatedDuration = duration;
    }

    // Validate status
    let status: "SCHEDULED" | "EN_ROUTE" | "ON_SITE" | "COMPLETED" | "CANCELLED" = "SCHEDULED";
    if (data.status) {
      const s = validateStatus(data.status, CALENDAR_STATUSES);
      if (s === "SCHEDULED" || s === "COMPLETED" || s === "CANCELLED") {
        // EN_ROUTE and ON_SITE are runtime statuses — imported events get SCHEDULED or COMPLETED
        status = s === "CANCELLED" ? "CANCELLED" : s === "COMPLETED" ? "COMPLETED" : "SCHEDULED";
      } else if (s === "EN_ROUTE" || s === "ON_SITE") {
        status = "SCHEDULED";
      } else {
        errors.push({
          row: rowNum,
          column: "status",
          message: `Status must be one of: SCHEDULED, COMPLETED, CANCELLED`,
          value: data.status,
        });
        continue;
      }
    }

    // Dedup check
    const dedupKey = `${data.title.trim().toLowerCase()}|${dateStr}`;
    if (existingKeys.has(dedupKey)) {
      skippedExisting++;
      continue;
    }
    existingKeys.add(dedupKey);

    toCreate.push({
      businessId,
      organizationId: organizationId || null,
      title: data.title.trim(),
      date: eventDate,
      endDate,
      notes: data.notes?.trim() || null,
      status,
      estimatedDuration,
      startTime,
      location: data.location?.trim() || null,
      createdById: null,
    });
  }

  if (toCreate.length > 0) {
    await db.calendarEvent.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
