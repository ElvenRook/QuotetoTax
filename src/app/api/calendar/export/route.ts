import { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/server/api-utils";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listCalendarItems } from "@/server/calendar";
import { toISODate } from "@/lib/format";

/**
 * GET /api/calendar/export — download an ICS file of all calendar events and jobs.
 * Works with Google Calendar, Apple Calendar, Outlook, and any ICS-compatible app.
 */
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "calendar:read");
    const url = new URL(req.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

    // Default to the next 90 days if no range specified
    const fromDate = from || toISODate(new Date());
    const toDate = to || toISODate(new Date(Date.now() + 90 * 86_400_000));

    const items = await listCalendarItems(session.user.id, businessId, fromDate, toDate);

    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Quotation Master//Calendar//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
    ];

    for (const item of items) {
      const uid = item.kind === "event" ? item.id : item.quotationId;
      const summary = item.kind === "event" ? item.title : `${item.quoteNumber} — ${item.title}`;
      const description = item.kind === "event"
        ? (item.notes ?? "")
        : `Status: ${item.status}${item.clientName ? `\nClient: ${item.clientName}` : ""}`;

      const dateStr = item.kind === "event" ? item.date : (item.startDate || item.completionDate);
      if (!dateStr) continue;

      const dtStart = dateStr.replace(/-/g, "");
      const endDate = item.kind === "event" ? item.endDate : item.completionDate;
      // ICS all-day events: DTEND is exclusive, so add 1 day
      const dtEnd = endDate
        ? toISODate(new Date(new Date(endDate).getTime() + 86_400_000)).replace(/-/g, "")
        : toISODate(new Date(new Date(dateStr).getTime() + 86_400_000)).replace(/-/g, "");

      const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${uid}@quotation-master`);
      lines.push(`DTSTAMP:${now}`);
      lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
      lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
      lines.push(`SUMMARY:${icsEscape(summary)}`);
      if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`);
      lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");

    const icsContent = lines.join("\r\n");
    const filename = `quotation-master-calendar-${fromDate}-to-${toDate}.ics`;

    return new NextResponse(icsContent, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}

/** Escape special characters for ICS format. */
function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}
