/**
 * Shared reminder configuration types and parser.
 *
 * Used by:
 *   - `server/reminders.ts` (canonical server-side)
 *   - `server/sweep-logic.ts` (standalone sweep script)
 *   - `components/settings/ReminderConfigSection.tsx` (client-side)
 */

export interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  intervalDays: [7, 14, 21],
  maxReminders: 3,
};

/**
 * Parse a JSON string into a ReminderConfig.
 * Handles NaN filtering, max-cap at 10, and fallback to defaults.
 */
export function parseReminderConfig(json: string | null | undefined): ReminderConfig {
  if (!json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(json) as Partial<ReminderConfig>;
    const intervalDays = Array.isArray(parsed.intervalDays)
      ? parsed.intervalDays.filter((d): d is number => typeof d === "number" && d > 0)
      : DEFAULT_REMINDER_CONFIG.intervalDays;
    const maxReminders =
      typeof parsed.maxReminders === "number" && parsed.maxReminders > 0
        ? Math.min(parsed.maxReminders, 10)
        : DEFAULT_REMINDER_CONFIG.maxReminders;
    return { intervalDays: intervalDays.length > 0 ? intervalDays : DEFAULT_REMINDER_CONFIG.intervalDays, maxReminders };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}
