import "server-only";

import { db } from "@/server/db";
import { getReminderConfig } from "@/server/reminders";
import { getTransportForBusiness } from "@/server/sms-transport";
import { sendAppointmentSms } from "@/server/sms-senders";
import { log } from "@/lib/log";

/**
 * Day-before + morning-of SMS reminders to the customer for calendar
 * appointments (Phase A). Opt-in per business via reminderConfigJson
 * (`appointmentSms: true`).
 *
 * Scope v1: quotation-linked events only — the customer's phone comes from
 * the quotation's client. Quiet hours 08:00–20:00 (server local, UK): the
 * daily scheduler runs at 08:00 so both reminders fire inside the window;
 * manual sweeps outside it are no-ops until the window opens.
 *
 * Idempotency: CalendarEvent.smsDayBeforeSentAt / smsMorningOfSentAt are
 * stamped once a send has been attempted (even on provider failure) so a
 * broken provider can't trigger a retry storm of duplicate texts.
 */

const QUIET_HOURS_START = 8;
const QUIET_HOURS_END = 20;

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function formatWhenLabel(event: { date: Date; startTime: Date | null }): string {
  const day = event.date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  if (!event.startTime) return day;
  const time = event.startTime.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${day} at ${time}`;
}

export async function sweepAppointmentSms(businessId: string): Promise<{ sent: number }> {
  const config = await getReminderConfig(businessId);
  if (!config.appointmentSms) return { sent: 0 };

  const now = new Date();
  const hour = now.getHours();
  if (hour < QUIET_HOURS_START || hour >= QUIET_HOURS_END) return { sent: 0 };

  const transport = await getTransportForBusiness(businessId);
  if (!transport) return { sent: 0 };

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true },
  });
  if (!business) return { sent: 0 };

  const todayKey = localDayKey(now);
  const tomorrowKey = localDayKey(addDays(now, 1));
  const startOfToday = addDays(now, 0);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfDayAfter = addDays(startOfToday, 2);

  const events = await db.calendarEvent.findMany({
    where: {
      businessId,
      status: { not: "CANCELLED" },
      quotationId: { not: null },
      date: { gte: startOfToday, lt: startOfDayAfter },
      OR: [{ smsDayBeforeSentAt: null }, { smsMorningOfSentAt: null }],
    },
    select: {
      id: true,
      title: true,
      date: true,
      startTime: true,
      location: true,
      quotationId: true,
      smsDayBeforeSentAt: true,
      smsMorningOfSentAt: true,
      quotation: {
        select: {
          client: {
            select: {
              mobile: true,
              phone: true,
              smsChaserOptOut: true,
            },
          },
        },
      },
    },
  });

  let sent = 0;

  for (const event of events) {
    const dayKey = localDayKey(event.date);
    const wantDayBefore = dayKey === tomorrowKey && !event.smsDayBeforeSentAt;
    const wantMorningOf = dayKey === todayKey && !event.smsMorningOfSentAt;
    if (!wantDayBefore && !wantMorningOf) continue;

    const client = event.quotation?.client;
    const phone = client?.mobile?.trim() || client?.phone?.trim() || null;
    if (!phone || client?.smsChaserOptOut) continue;

    const stampField = wantDayBefore ? "smsDayBeforeSentAt" : "smsMorningOfSentAt";

    const result = await sendAppointmentSms(businessId, {
      quotationId: event.quotationId,
      clientPhone: phone,
      businessName: business.name,
      title: event.title,
      whenLabel: formatWhenLabel(event),
      location: event.location,
    });

    // Stamp after the attempt regardless of outcome (transport is present —
    // a provider failure must not retry the same reminder every sweep).
    await db.calendarEvent.update({
      where: { id: event.id },
      data: { [stampField]: now },
    });

    if (result) {
      sent++;
      log("info", "appointment_sms_sent", {
        businessId,
        eventId: event.id,
        reminder: wantDayBefore ? "day_before" : "morning_of",
      });
    }
  }

  return { sent };
}
