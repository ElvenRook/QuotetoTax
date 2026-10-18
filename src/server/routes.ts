import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { parseISODate, toISODate } from "@/lib/format";

/**
 * Route planning — builds Google Maps deep links from today's calendar events.
 * Free, no API key needed.
 *
 * Dates are UK-local calendar days: the window is local-midnight to
 * local-midnight (DST-safe via setDate), matching how the Calendar stores
 * event dates through `parseISODate`. Never use UTC-midnight boundaries here —
 * that leaks a job dated tomorrow (local midnight = 23:00Z the day before in
 * BST) into today's route.
 */

export interface RouteStop {
  address: string;
  label: string;
  eventId: string;
  time?: string;
}

/** UK-local day window [start of day, start of next day). */
function dayWindow(date: string): { start: Date; end: Date } {
  const start = parseISODate(date);
  if (!start) throw new ApiError("Invalid date", 400);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function formatTimeOfDay(value: Date | null): string | undefined {
  if (!value) return undefined;
  const h = String(value.getHours()).padStart(2, "0");
  const m = String(value.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/** Get route stops (located, non-cancelled calendar events) for a specific date. */
export async function getJobStops(
  businessId: string,
  date: string,
): Promise<RouteStop[]> {
  const { start, end } = dayWindow(date);

  const events = await db.calendarEvent.findMany({
    where: {
      businessId,
      date: { gte: start, lt: end },
      status: { not: "CANCELLED" },
      location: { not: null },
    },
    orderBy: [{ startTime: { sort: "asc", nulls: "last" } }, { date: "asc" }],
  });

  const stops: RouteStop[] = [];
  for (const e of events) {
    if (!e.location) continue;
    stops.push({
      address: e.location,
      label: e.title,
      eventId: e.id,
      time: formatTimeOfDay(e.startTime),
    });
  }

  return stops;
}

/** Get today's route stops (UK-local calendar day). */
export async function getTodaysStops(businessId: string): Promise<RouteStop[]> {
  const today = toISODate(new Date());
  return getJobStops(businessId, today);
}

/**
 * Build a Google Maps directions URL from a list of stops.
 * First stop = origin, last stop = destination, middle stops = waypoints.
 * Format: https://www.google.com/maps/dir/?api=1&destination=...&waypoints=...&travelmode=driving
 */
export function buildRouteUrl(stops: RouteStop[]): string {
  if (stops.length === 0) throw new ApiError("No stops to route", 400);

  const params = new URLSearchParams();
  params.set("api", "1");
  params.set("travelmode", "driving");

  if (stops.length === 1) {
    // Single destination — just set destination
    params.set("destination", stops[0].address);
  } else {
    // Multiple stops: first = origin (implicit), last = destination, middle = waypoints
    const destination = stops[stops.length - 1].address;
    const waypoints = stops.slice(1, -1).map((s) => s.address).join("|");
    params.set("destination", destination);
    if (waypoints) params.set("waypoints", waypoints);
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Get available dates with scheduled events in a month (UK-local month bounds). */
export async function getMonthJobDates(
  businessId: string,
  year: number,
  month: number,
): Promise<string[]> {
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 1);

  const events = await db.calendarEvent.findMany({
    where: {
      businessId,
      date: { gte: startDate, lt: endDate },
      status: { not: "CANCELLED" },
    },
    select: { date: true },
  });

  const dates = new Set<string>();
  for (const e of events) {
    dates.add(toISODate(e.date));
  }

  return Array.from(dates).sort();
}
