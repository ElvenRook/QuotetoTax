"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import {
  parseReminderConfig,
  DEFAULT_REMINDER_CONFIG,
  type ReminderChannel,
} from "@/lib/reminder-config";

function parseDaysInput(raw: string, fallback: number[]): number[] {
  const parsed = raw
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n) && n > 0);
  return parsed.length > 0 ? parsed : fallback;
}

export function ReminderConfigSection({ reminderConfigJson, onChange }: { reminderConfigJson: string; onChange: (json: string) => void }) {
  const config = parseReminderConfig(reminderConfigJson);
  const [intervals, setIntervals] = useState(config.intervalDays.join(", "));
  const [quoteIntervals, setQuoteIntervals] = useState(config.quoteIntervalDays.join(", "));
  const [max, setMax] = useState(String(config.maxReminders));
  const [channel, setChannel] = useState<ReminderChannel>(config.channel);
  const [appointmentSms, setAppointmentSms] = useState(config.appointmentSms);

  const buildJson = (overrides: Partial<{ channel: ReminderChannel; appointmentSms: boolean }> = {}) => {
    const maxReminders = Math.min(Math.max(parseInt(max, 10) || 3, 1), 10);
    return JSON.stringify({
      intervalDays: parseDaysInput(intervals, DEFAULT_REMINDER_CONFIG.intervalDays),
      maxReminders,
      quoteIntervalDays: parseDaysInput(quoteIntervals, DEFAULT_REMINDER_CONFIG.quoteIntervalDays),
      channel,
      appointmentSms,
      ...overrides,
    });
  };

  const handleSave = () => onChange(buildJson());

  const handleChannelChange = (value: ReminderChannel) => {
    setChannel(value);
    onChange(buildJson({ channel: value }));
  };

  const handleAppointmentSmsChange = (checked: boolean) => {
    setAppointmentSms(checked);
    onChange(buildJson({ appointmentSms: checked }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Automated Payment Reminders</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Send automatic chasers when invoices become overdue and follow-ups for sent quotations. Clients can opt out individually from their profile.
        </p>
      </div>
      <Field label="Delivery channel" htmlFor="reminderChannel" hint="SMS is best-effort and requires an SMS provider — it may incur per-message costs">
        <Select id="reminderChannel" value={channel} onChange={(e) => handleChannelChange(e.target.value as ReminderChannel)}>
          <option value="email">Email only</option>
          <option value="sms">SMS only</option>
          <option value="both">Email and SMS</option>
        </Select>
      </Field>
      <Field label="Reminder intervals (days after due date)" htmlFor="reminderIntervals" hint="Comma-separated, e.g. 7, 14, 21">
        <Input
          id="reminderIntervals"
          value={intervals}
          onChange={(e) => setIntervals(e.target.value)}
          onBlur={handleSave}
          placeholder="7, 14, 21"
        />
      </Field>
      <Field label="Quote follow-up intervals (days after sending)" htmlFor="quoteFollowUpIntervals" hint="Comma-separated, e.g. 3, 7, 14">
        <Input
          id="quoteFollowUpIntervals"
          value={quoteIntervals}
          onChange={(e) => setQuoteIntervals(e.target.value)}
          onBlur={handleSave}
          placeholder="3, 7, 14"
        />
      </Field>
      <Field label="Maximum reminders per invoice / quotation" htmlFor="maxReminders" hint="Between 1 and 10">
        <Input
          id="maxReminders"
          type="number"
          min={1}
          max={10}
          value={max}
          onChange={(e) => setMax(e.target.value)}
          onBlur={handleSave}
        />
      </Field>
      <div className="flex items-start gap-2">
        <input
          id="appointmentSms"
          type="checkbox"
          checked={appointmentSms}
          onChange={(e) => handleAppointmentSmsChange(e.target.checked)}
          className="mt-1 size-4"
        />
        <div>
          <label htmlFor="appointmentSms" className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            Appointment reminder texts
          </label>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Text the customer the day before and the morning of a scheduled appointment (quotation-linked jobs with a phone number on file). Sent between 08:00 and 20:00.
          </p>
        </div>
      </div>
      <p className="text-xs text-slate-500 dark:text-zinc-400">
        Reminders are sent automatically on a daily sweep. Each email reminder includes the invoice PDF attached; SMS messages link to the secure document page.
      </p>
    </div>
  );
}
