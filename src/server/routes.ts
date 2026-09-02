import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getBusinessIdForOwner } from "@/server/businesses";
import { toISODate } from "@/lib/format";
import type { QuoteStatus } from "@prisma/client";

/**
 * Route planning — generates Google Maps deep links from scheduled jobs.
 * Free, no API key needed.
 */

const ROUTE_JOB_STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED"];

export interface RouteStop {
  address: string;
  label: string;
  quotationId: string;
  quoteNumber: string;
  time?: string;
}

/** Build a formatted address string from a quotation's site address fields. */
function formatSiteAddress(q: {
  siteAddressLine1?: string | null;
  siteAddressLine2?: string | null;
  siteCity?: string | null;
  sitePostcode?: string | null;
  client?: { addressLine1?: string | null; addressLine2?: string | null; city?: string | null; postcode?: string | null } | null;
}): string | null {
  const parts = [
    q.siteAddressLine1,
    q.siteAddressLine2,
    q.siteCity,
    q.sitePostcode,
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(", ");

  // Fallback to client address
  const clientParts = [
    q.client?.addressLine1,
    q.client?.addressLine2,
    q.client?.city,
    q.client?.postcode,
  ].filter(Boolean);
  if (clientParts.length > 0) return clientParts.join(", ");

  return null;
}

/** Get job stops for a specific date. */
export async function getJobStops(
  ownerId: string,
  date: string,
): Promise<RouteStop[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("No business profile found", 404);

  const targetDate = new Date(date + "T00:00:00.000Z");
  const nextDay = new Date(targetDate.getTime() + 86_400_000);

  const quotations = await db.quotation.findMany({
    where: {
      businessId,
      status: { in: ROUTE_JOB_STATUSES },
      startDate: { gte: targetDate, lt: nextDay },
    },
    include: { client: true },
    orderBy: { startDate: "asc" },
  });

  const stops: RouteStop[] = [];
  for (const q of quotations) {
    const address = formatSiteAddress(q);
    if (!address) continue;
    stops.push({
      address,
      label: q.title || q.quoteNumber,
      quotationId: q.id,
      quoteNumber: q.quoteNumber,
      time: q.startDate ? toISODate(q.startDate) : undefined,
    });
  }

  return stops;
}

/** Get today's job stops. */
export async function getTodaysStops(ownerId: string): Promise<RouteStop[]> {
  const today = toISODate(new Date());
  return getJobStops(ownerId, today);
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

/** Get available dates with scheduled jobs in a month. */
export async function getMonthJobDates(
  ownerId: string,
  year: number,
  month: number,
): Promise<string[]> {
  const businessId = await getBusinessIdForOwner(ownerId);
  if (!businessId) throw new ApiError("No business profile found", 404);

  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59));

  const quotations = await db.quotation.findMany({
    where: {
      businessId,
      status: { in: ROUTE_JOB_STATUSES },
      startDate: { gte: startDate, lte: endDate },
    },
    select: { startDate: true },
  });

  const dates = new Set<string>();
  for (const q of quotations) {
    if (q.startDate) dates.add(toISODate(q.startDate));
  }

  return Array.from(dates).sort();
}
