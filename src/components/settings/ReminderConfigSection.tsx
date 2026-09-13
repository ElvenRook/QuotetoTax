"use client";

import { useState } from "react";
import { Input } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { parseReminderConfig } from "@/lib/reminder-config";

export function ReminderConfigSection({ reminderConfigJson, onChange }: { reminderConfigJson: string; onChange: (json: string) => void }) {
  const config = parseReminderConfig(reminderConfigJson);
  const [intervals, setIntervals] = useState(config.intervalDays.join(", "));
  const [max, setMax] = useState(String(config.maxReminders));

  const handleSave = () => {
    const parsed = intervals
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);
    const maxReminders = Math.min(Math.max(parseInt(max, 10) || 3, 1), 10);
    onChange(JSON.stringify({ intervalDays: parsed.length > 0 ? parsed : [7, 14, 21], maxReminders }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">Automated Payment Reminders</h3>
        <p className="mt-1 text-sm text-slate-500">
          Send automatic chaser emails when invoices become overdue. Clients can opt out individually from their profile.
        </p>
      </div>
      <Field label="Reminder intervals (days after due date)" htmlFor="reminderIntervals" hint="Comma-separated, e.g. 7, 14, 21">
        <Input
          id="reminderIntervals"
          value={intervals}
          onChange={(e) => setIntervals(e.target.value)}
          onBlur={handleSave}
          placeholder="7, 14, 21"
        />
      </Field>
      <Field label="Maximum reminders per invoice" htmlFor="maxReminders" hint="Between 1 and 10">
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
      <p className="text-xs text-slate-500">
        Reminders are sent automatically on a daily sweep. Each reminder includes the invoice PDF attached.
      </p>
    </div>
  );
}
