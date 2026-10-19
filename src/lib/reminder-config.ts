/**
 * Shared reminder configuration types and parser.
 *
 * Used by:
 *   - `server/reminders.ts` (canonical server-side)
 *   - `server/sweep-logic.ts` (standalone sweep script)
 *   - `components/settings/ReminderConfigSection.tsx` (client-side)
 *
 * Historical note: this config used to carry a delivery `channel`
 * (email/sms/both) and an `appointmentSms` opt-in. Server-side SMS was
 * removed — users send SMS from their own phones — so legacy keys in stored
 * JSON are now ignored and everything is delivered by email.
 */

export interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
  /** Days after sending a quotation before each follow-up chaser fires. */
  quoteIntervalDays: number[];
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  intervalDays: [7, 14, 21],
  maxReminders: 3,
  quoteIntervalDays: [3, 7, 14],
};

function parseDays(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return fallback;
  const days = value.filter((d): d is number => typeof d === "number" && Number.isFinite(d) && d > 0);
  return days.length > 0 ? days : fallback;
}

/**
 * Parse a JSON string into a ReminderConfig.
 * Handles NaN filtering, max-cap at 10, and fallback to defaults.
 * Unknown/legacy fields (including `channel` and `appointmentSms`) are
 * ignored; missing fields default.
 */
export function parseReminderConfig(json: string | null | undefined): ReminderConfig {
  if (!json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(json) as Partial<ReminderConfig>;
    const maxReminders =
      typeof parsed.maxReminders === "number" && parsed.maxReminders > 0
        ? Math.min(parsed.maxReminders, 10)
        : DEFAULT_REMINDER_CONFIG.maxReminders;
    return {
      intervalDays: parseDays(parsed.intervalDays, DEFAULT_REMINDER_CONFIG.intervalDays),
      maxReminders,
      quoteIntervalDays: parseDays(parsed.quoteIntervalDays, DEFAULT_REMINDER_CONFIG.quoteIntervalDays),
    };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}
