/**
 * Shared reminder configuration types and parser.
 *
 * Used by:
 *   - `server/reminders.ts` (canonical server-side)
 *   - `server/sweep-logic.ts` (standalone sweep script)
 *   - `components/settings/ReminderConfigSection.tsx` (client-side)
 */

export type ReminderChannel = "email" | "sms" | "both";

export interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
  /** How chasers are delivered. Default "email" — SMS is opt-in because the
   *  platform/self-hoster pays per message. */
  channel: ReminderChannel;
  /** Days after sending a quotation before each follow-up chaser fires. */
  quoteIntervalDays: number[];
  /** Day-before + morning-of SMS to the customer for calendar appointments. */
  appointmentSms: boolean;
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  intervalDays: [7, 14, 21],
  maxReminders: 3,
  channel: "email",
  quoteIntervalDays: [3, 7, 14],
  appointmentSms: false,
};

const CHANNELS: ReminderChannel[] = ["email", "sms", "both"];

function parseDays(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) return fallback;
  const days = value.filter((d): d is number => typeof d === "number" && Number.isFinite(d) && d > 0);
  return days.length > 0 ? days : fallback;
}

/**
 * Parse a JSON string into a ReminderConfig.
 * Handles NaN filtering, max-cap at 10, unknown channel values, and fallback
 * to defaults. Unknown/legacy fields are ignored; missing fields default.
 */
export function parseReminderConfig(json: string | null | undefined): ReminderConfig {
  if (!json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(json) as Partial<ReminderConfig>;
    const maxReminders =
      typeof parsed.maxReminders === "number" && parsed.maxReminders > 0
        ? Math.min(parsed.maxReminders, 10)
        : DEFAULT_REMINDER_CONFIG.maxReminders;
    const channel: ReminderChannel =
      typeof parsed.channel === "string" && CHANNELS.includes(parsed.channel as ReminderChannel)
        ? (parsed.channel as ReminderChannel)
        : DEFAULT_REMINDER_CONFIG.channel;
    return {
      intervalDays: parseDays(parsed.intervalDays, DEFAULT_REMINDER_CONFIG.intervalDays),
      maxReminders,
      channel,
      quoteIntervalDays: parseDays(parsed.quoteIntervalDays, DEFAULT_REMINDER_CONFIG.quoteIntervalDays),
      appointmentSms: parsed.appointmentSms === true,
    };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}

/** Does the given channel deliver by email? */
export function channelSendsEmail(channel: ReminderChannel): boolean {
  return channel !== "sms";
}

/** Does the given channel deliver by SMS? */
export function channelSendsSms(channel: ReminderChannel): boolean {
  return channel !== "email";
}
