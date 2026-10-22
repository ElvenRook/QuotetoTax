import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { csvEscape } from "@/lib/csv";

// ---------------------------------------------------------------------------
// Time Tracking Settings
// ---------------------------------------------------------------------------

export type TimeTrackingSettingsData = {
  id: string;
  businessId: string;
  timerMode: string;
  breakTracking: boolean;
  gpsEnabled: boolean;
  gpsOnClockIn: boolean;
  gpsOnClockOut: boolean;
  gpsOnStatusChange: boolean;
  offlineEnabled: boolean;
  geofenceEnabled: boolean;
  geofenceRadiusMeters: number;
  defaultLabourRatePence: bigint | null;
  gdprNoticeShown: boolean;
  gdprConsentAt: Date | null;
};

/**
 * Get or create time tracking settings for a business.
 * Uses upsert so the first call creates defaults.
 */
export async function getOrCreateTimeTrackingSettings(
  businessId: string,
): Promise<TimeTrackingSettingsData> {
  const existing = await db.timeTrackingSettings.findUnique({
    where: { businessId },
  });
  if (existing) return existing;

  return db.timeTrackingSettings.create({
    data: { businessId },
  });
}

/**
 * Update time tracking settings for a business.
 */
export async function updateTimeTrackingSettings(
  businessId: string,
  patch: Record<string, unknown>,
): Promise<TimeTrackingSettingsData> {
  // Ensure settings exist first
  await getOrCreateTimeTrackingSettings(businessId);

  const allowed = [
    "timerMode",
    "breakTracking",
    "gpsEnabled",
    "gpsOnClockIn",
    "gpsOnClockOut",
    "gpsOnStatusChange",
    "offlineEnabled",
    "geofenceEnabled",
    "geofenceRadiusMeters",
    "defaultLabourRatePence",
    "gdprNoticeShown",
    "gdprConsentAt",
  ];

  const data: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in patch) {
      data[key] = patch[key];
    }
  }

  if (Object.keys(data).length === 0) {
    return getOrCreateTimeTrackingSettings(businessId);
  }

  return db.timeTrackingSettings.update({
    where: { businessId },
    data,
  });
}

// ---------------------------------------------------------------------------
// Time Entries
// ---------------------------------------------------------------------------

export type TimeEntryData = {
  id: string;
  businessId: string;
  organizationId: string | null;
  userId: string;
  calendarEventId: string | null;
  jobId: string | null;
  type: string;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number | null;
  isManualEntry: boolean;
  startLatitude: number | null;
  startLongitude: number | null;
  startAccuracy: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  endAccuracy: number | null;
  source: string;
  notes: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Start a new timer entry.
 */
export async function startTimeEntry(
  businessId: string,
  userId: string,
  input: {
    calendarEventId?: string | null;
    jobId?: string | null;
    type?: string;
    startedAt?: string;
    notes?: string;
    isManualEntry?: boolean;
    durationMinutes?: number;
    startLatitude?: number;
    startLongitude?: number;
    startAccuracy?: number;
    source?: string;
  },
): Promise<TimeEntryData> {
  // Check for an already-running entry for this user
  const running = await db.timeEntry.findFirst({
    where: {
      businessId,
      userId,
      endedAt: null,
    },
  });
  if (running) {
    throw new ApiError("You already have a running timer. Stop it before starting a new one.", 409);
  }

  // Tenant-scope the linked FKs (R-04): a foreign calendarEventId/jobId must
  // not be attachable — it would leak status/timing data across businesses.
  if (input.calendarEventId) {
    const event = await db.calendarEvent.findFirst({
      where: { id: input.calendarEventId, businessId },
      select: { id: true },
    });
    if (!event) throw new ApiError("Calendar event not found", 404);
  }
  if (input.jobId) {
    const job = await db.jobCosting.findFirst({
      where: { id: input.jobId, businessId },
      select: { id: true },
    });
    if (!job) throw new ApiError("Job not found", 404);
  }

  const now = input.startedAt ? new Date(input.startedAt) : new Date();

  // If manual entry, compute endedAt from duration
  let endedAt: Date | null = null;
  let durationMinutes: number | null = null;
  if (input.isManualEntry && input.durationMinutes) {
    durationMinutes = input.durationMinutes;
    endedAt = new Date(now.getTime() + durationMinutes * 60_000);
  }

  const entry = await db.timeEntry.create({
    data: {
      businessId,
      userId,
      calendarEventId: input.calendarEventId ?? null,
      jobId: input.jobId ?? null,
      type: input.type ?? "LABOUR",
      startedAt: now,
      endedAt,
      durationMinutes,
      isManualEntry: input.isManualEntry ?? false,
      source: input.source ?? (input.isManualEntry ? "MANUAL" : "TIMER"),
      startLatitude: input.startLatitude ?? null,
      startLongitude: input.startLongitude ?? null,
      startAccuracy: input.startAccuracy ?? null,
      notes: input.notes ?? null,
      createdBy: userId,
    },
  });

  // Update calendar event timestamps if linked
  if (input.calendarEventId) {
    const event = await db.calendarEvent.findFirst({
      where: { id: input.calendarEventId, businessId },
      select: { status: true },
    });
    if (event) {
      const updateData: Record<string, unknown> = {};
      if (event.status === "EN_ROUTE" && !input.isManualEntry) {
        updateData.enRouteStartedAt = now;
        if (input.startLatitude != null) updateData.departureLatitude = input.startLatitude;
        if (input.startLongitude != null) updateData.departureLongitude = input.startLongitude;
      } else if (event.status === "ON_SITE" && !input.isManualEntry) {
        updateData.onSiteStartedAt = now;
        if (input.startLatitude != null) updateData.arrivalLatitude = input.startLatitude;
        if (input.startLongitude != null) updateData.arrivalLongitude = input.startLongitude;
      }
      if (Object.keys(updateData).length > 0) {
        await db.calendarEvent.update({
          where: { id: input.calendarEventId },
          data: updateData,
        });
      }
    }
  }

  return entry;
}

/**
 * Stop a running timer entry.
 */
export async function stopTimeEntry(
  businessId: string,
  entryId: string,
  userId: string,
  input: {
    endLatitude?: number;
    endLongitude?: number;
    endAccuracy?: number;
    notes?: string;
  } = {},
): Promise<TimeEntryData> {
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId, userId },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);
  if (entry.endedAt) throw new ApiError("Time entry is already stopped", 409);

  const now = new Date();
  const durationMs = now.getTime() - entry.startedAt.getTime();
  const durationMinutes = Math.max(1, Math.round(durationMs / 60_000));

  return db.timeEntry.update({
    where: { id: entryId },
    data: {
      endedAt: now,
      durationMinutes,
      endLatitude: input.endLatitude ?? null,
      endLongitude: input.endLongitude ?? null,
      endAccuracy: input.endAccuracy ?? null,
      notes: input.notes ? (entry.notes ? `${entry.notes}\n${input.notes}` : input.notes) : entry.notes,
    },
  });
}

/**
 * List time entries for a business, optionally filtered by user, date range, or job.
 */
export async function listTimeEntries(
  businessId: string,
  filters: {
    userId?: string;
    from?: string;
    to?: string;
    calendarEventId?: string;
    jobId?: string;
  } = {},
): Promise<TimeEntryData[]> {
  const where: Record<string, unknown> = { businessId };

  if (filters.userId) where.userId = filters.userId;
  if (filters.calendarEventId) where.calendarEventId = filters.calendarEventId;
  if (filters.jobId) where.jobId = filters.jobId;

  if (filters.from || filters.to) {
    where.startedAt = {};
    if (filters.from) (where.startedAt as Record<string, Date>).gte = new Date(filters.from);
    if (filters.to) (where.startedAt as Record<string, Date>).lte = new Date(filters.to);
  }

  return db.timeEntry.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take: 500,
  });
}

/**
 * Get summary of time entries grouped by day or week.
 */
export async function getTimeEntrySummary(
  businessId: string,
  filters: {
    userId?: string;
    from: string;
    to: string;
    groupBy?: "day" | "week";
  },
): Promise<
  Array<{
    date: string;
    totalMinutes: number;
    labourMinutes: number;
    travelMinutes: number;
    breakMinutes: number;
    entryCount: number;
  }>
> {
  const entries = await db.timeEntry.findMany({
    where: {
      businessId,
      ...(filters.userId ? { userId: filters.userId } : {}),
      startedAt: {
        gte: new Date(filters.from),
        lte: new Date(filters.to),
      },
      endedAt: { not: null },
    },
    select: {
      type: true,
      startedAt: true,
      durationMinutes: true,
    },
  });

  // Group by day or week
  const grouped: Record<
    string,
    {
      date: string;
      totalMinutes: number;
      labourMinutes: number;
      travelMinutes: number;
      breakMinutes: number;
      entryCount: number;
    }
  > = {};

  for (const entry of entries) {
    const date = new Date(entry.startedAt);
    let key: string;

    if (filters.groupBy === "week") {
      // Get Monday of the week
      const day = date.getUTCDay();
      const diff = date.getUTCDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(date);
      monday.setUTCDate(diff);
      key = monday.toISOString().split("T")[0];
    } else {
      key = date.toISOString().split("T")[0];
    }

    if (!grouped[key]) {
      grouped[key] = {
        date: key,
        totalMinutes: 0,
        labourMinutes: 0,
        travelMinutes: 0,
        breakMinutes: 0,
        entryCount: 0,
      };
    }

    const mins = entry.durationMinutes ?? 0;
    grouped[key].totalMinutes += mins;
    grouped[key].entryCount += 1;

    if (entry.type === "LABOUR") grouped[key].labourMinutes += mins;
    else if (entry.type === "TRAVEL") grouped[key].travelMinutes += mins;
    else if (entry.type === "BREAK") grouped[key].breakMinutes += mins;
  }

  return Object.values(grouped).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Export time entries as CSV rows.
 */
export async function exportTimeEntriesCsv(
  businessId: string,
  filters: {
    userId?: string;
    from?: string;
    to?: string;
  },
): Promise<string> {
  const entries = await listTimeEntries(businessId, filters);

  const header = "Date,User,Type,Start,End,Duration (min),Job,Notes,Source,GPS Start,GPS End";
  const rows = entries.map((e) => {
    const start = e.startedAt.toISOString();
    const end = e.endedAt?.toISOString() ?? "";
    const gpsStart =
      e.startLatitude != null && e.startLongitude != null
        ? `${e.startLatitude.toFixed(6)},${e.startLongitude.toFixed(6)}`
        : "";
    const gpsEnd =
      e.endLatitude != null && e.endLongitude != null
        ? `${e.endLatitude.toFixed(6)},${e.endLongitude.toFixed(6)}`
        : "";
    return [
      e.startedAt.toISOString().split("T")[0],
      e.userId,
      e.type,
      start,
      end,
      e.durationMinutes ?? "",
      e.calendarEventId ?? e.jobId ?? "",
      e.notes ?? "",
      e.source,
      gpsStart,
      gpsEnd,
    ].map((cell) => csvEscape(String(cell))).join(",");
  });

  return [header, ...rows].join("\n");
}

/**
 * Delete a time entry (only if it's a manual entry or belongs to the user).
 */
export async function deleteTimeEntry(
  businessId: string,
  entryId: string,
  userId: string,
): Promise<void> {
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);
  if (entry.createdBy !== userId && entry.userId !== userId) {
    throw new ApiError("You can only delete your own time entries", 403);
  }

  await db.timeEntry.delete({ where: { id: entryId } });
}

/**
 * Get the currently running timer for a user.
 */
export async function getRunningTimer(
  businessId: string,
  userId: string,
): Promise<TimeEntryData | null> {
  return db.timeEntry.findFirst({
    where: {
      businessId,
      userId,
      endedAt: null,
    },
    orderBy: { startedAt: "desc" },
  });
}

/**
 * Get a single time entry by ID (tenant-scoped).
 */
export async function getTimeEntry(
  businessId: string,
  entryId: string,
): Promise<TimeEntryData> {
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);
  return entry;
}

/**
 * Update a time entry (type, notes, duration adjustment).
 */
export async function updateTimeEntry(
  businessId: string,
  entryId: string,
  userId: string,
  patch: {
    type?: string;
    notes?: string | null;
    durationMinutes?: number | null;
    endedAt?: string;
    endLatitude?: number;
    endLongitude?: number;
    endAccuracy?: number;
  },
): Promise<TimeEntryData> {
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);

  // Only the owner or creator can edit
  if (entry.userId !== userId && entry.createdBy !== userId) {
    throw new ApiError("You can only edit your own time entries", 403);
  }

  const data: Record<string, unknown> = {};

  if (patch.type !== undefined) data.type = patch.type;
  if (patch.notes !== undefined) data.notes = patch.notes;
  if (patch.durationMinutes !== undefined) data.durationMinutes = patch.durationMinutes;
  if (patch.endLatitude !== undefined) data.endLatitude = patch.endLatitude;
  if (patch.endLongitude !== undefined) data.endLongitude = patch.endLongitude;
  if (patch.endAccuracy !== undefined) data.endAccuracy = patch.endAccuracy;

  if (patch.endedAt !== undefined) {
    data.endedAt = new Date(patch.endedAt);
    // Recalculate duration if endedAt changes
    const durationMs = new Date(patch.endedAt).getTime() - entry.startedAt.getTime();
    data.durationMinutes = Math.max(1, Math.round(durationMs / 60_000));
  }

  if (Object.keys(data).length === 0) return entry;

  return db.timeEntry.update({
    where: { id: entryId },
    data,
  });
}

// ---------------------------------------------------------------------------
// GPS Log — continuous tracking during active timers
// ---------------------------------------------------------------------------

export type GpsLogData = {
  id: string;
  timeEntryId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: Date;
};

/**
 * Record a GPS log point during an active timer.
 */
export async function createGpsLog(
  businessId: string,
  entryId: string,
  latitude: number,
  longitude: number,
  accuracy?: number,
): Promise<GpsLogData> {
  // Verify the entry belongs to this business
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId },
    select: { id: true },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);

  return db.gpsLog.create({
    data: {
      timeEntryId: entryId,
      latitude,
      longitude,
      accuracy: accuracy ?? null,
    },
  });
}

/**
 * List GPS log points for a time entry.
 */
export async function listGpsLogs(
  businessId: string,
  entryId: string,
): Promise<GpsLogData[]> {
  // Verify the entry belongs to this business
  const entry = await db.timeEntry.findFirst({
    where: { id: entryId, businessId },
    select: { id: true },
  });
  if (!entry) throw new ApiError("Time entry not found", 404);

  return db.gpsLog.findMany({
    where: { timeEntryId: entryId },
    orderBy: { recordedAt: "asc" },
  });
}

// ---------------------------------------------------------------------------
// JobCosting Integration — convert time entries to labour cost entries
// ---------------------------------------------------------------------------

/**
 * Convert completed time entries to labour cost entries for a job.
 * Called when a timer is stopped and linked to a job, or manually via batch.
 *
 * Labour rate priority:
 * 1. TimeTrackingSettings.defaultLabourRatePence (business default)
 * 2. QuotationLineItem.labourRatePencePerHour (job-specific)
 * 3. BusinessSettings.defaultLabourRatePence (global fallback)
 */
export async function syncTimeEntriesToJobCosts(
  businessId: string,
  jobId: string,
): Promise<{ synced: number; totalPence: number }> {
  // Find all completed time entries linked to this job that haven't been synced yet
  const entries = await db.timeEntry.findMany({
    where: {
      businessId,
      jobId,
      endedAt: { not: null },
      durationMinutes: { not: null },
      type: "LABOUR",
    },
  });

  if (entries.length === 0) return { synced: 0, totalPence: 0 };

  // Get labour rate
  const settings = await db.timeTrackingSettings.findUnique({ where: { businessId } });
  const bizSettings = await db.businessSettings.findUnique({ where: { businessId } });

  // Try to get rate from quotation line items
  const job = await db.jobCosting.findUnique({
    where: { id: jobId },
    include: {
      quotation: {
        include: { lineItems: true },
      },
    },
  });

  let ratePencePerHour = Number(settings?.defaultLabourRatePence ?? 0);
  if (ratePencePerHour === 0 && job?.quotation?.lineItems) {
    const labourItem = job.quotation.lineItems.find((li) => li.category === "LABOUR");
    if (labourItem?.labourRatePencePerHour) {
      ratePencePerHour = Number(labourItem.labourRatePencePerHour);
    }
  }
  if (ratePencePerHour === 0) {
    ratePencePerHour = Number(bizSettings?.defaultLabourRatePence ?? 0);
  }
  if (ratePencePerHour === 0) return { synced: 0, totalPence: 0 };

  let synced = 0;
  let totalPence = 0;

  for (const entry of entries) {
    if (!entry.durationMinutes) continue;

    const amountPence = Math.round((entry.durationMinutes / 60) * ratePencePerHour);
    if (amountPence <= 0) continue;

    // Check if already synced (by notes containing the time entry ID)
    const existing = await db.jobCostEntry.findFirst({
      where: {
        jobId,
        notes: { contains: `time:${entry.id}` },
      },
    });
    if (existing) continue;

    await db.jobCostEntry.create({
      data: {
        jobId,
        type: "LABOUR",
        description: `Labour — ${entry.durationMinutes}min`,
        amountPence: BigInt(amountPence),
        date: entry.startedAt,
        notes: `time:${entry.id}`,
      },
    });

    synced++;
    totalPence += amountPence;
  }

  return { synced, totalPence };
}
