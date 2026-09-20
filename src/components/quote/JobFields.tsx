"use client";

import { useState } from "react";
import type { QuoteDto } from "@/server/quotations";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/inputs";
import { toISODate } from "@/lib/format";

export function JobFields({
  quote,
  onPatch,
}: {
  quote: QuoteDto;
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="job-fields">
      <Field label="Job title" htmlFor="q-title" className="sm:col-span-2">
        <Input
          id="q-title"
          value={quote.title}
          onChange={(e) => onPatch({ title: e.target.value })}
          placeholder="e.g. Replacement boiler installation"
          maxLength={200}
          required
        />
      </Field>
      <Field label="Job description" htmlFor="q-desc" className="sm:col-span-2" hint="Describe the work — the more detail, the better the AI and quote accuracy.">
        <Textarea
          id="q-desc"
          rows={4}
          value={quote.description}
          onChange={(e) => onPatch({ description: e.target.value })}
          placeholder="e.g. Remove old combi boiler, supply and install new energy-efficient boiler, add magnetic filter and flush existing system…"
          maxLength={10_000}
          required
        />
      </Field>

      <DetailToggle label="Site & timing details" defaultOpen>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Site address line 1" htmlFor="site-a1" className="sm:col-span-2">
            <Input id="site-a1" value={quote.siteAddressLine1 ?? ""} onChange={(e) => onPatch({ siteAddressLine1: e.target.value || null })} placeholder="e.g. 12 High Street" required />
          </Field>
          <Field label="Site address line 2" htmlFor="site-a2" className="sm:col-span-2">
            <Input id="site-a2" value={quote.siteAddressLine2 ?? ""} onChange={(e) => onPatch({ siteAddressLine2: e.target.value || null })} placeholder="Flat, suite, building (optional)" />
          </Field>
          <Field label="Site city" htmlFor="site-city">
            <Input id="site-city" value={quote.siteCity ?? ""} onChange={(e) => onPatch({ siteCity: e.target.value || null })} required />
          </Field>
          <Field label="Site postcode" htmlFor="site-pc">
            <Input id="site-pc" value={quote.sitePostcode ?? ""} onChange={(e) => onPatch({ sitePostcode: e.target.value || null })} required />
          </Field>
          <Field label="Site contact" htmlFor="site-contact">
            <Input id="site-contact" value={quote.siteContact ?? ""} onChange={(e) => onPatch({ siteContact: e.target.value || null })} placeholder="Who to see on site" required />
          </Field>
          <Field label="Estimated start date" htmlFor="start">
            <Input id="start" type="date" value={toISODate(quote.startDate ? new Date(quote.startDate) : null)} onChange={(e) => onPatch({ startDate: e.target.value || null })} required />
          </Field>
          <Field label="Estimated completion date" htmlFor="complete">
            <Input id="complete" type="date" value={toISODate(quote.completionDate ? new Date(quote.completionDate) : null)} onChange={(e) => onPatch({ completionDate: e.target.value || null })} required />
          </Field>
          <Field label="Number of workers" htmlFor="workers">
            <Input id="workers" type="number" min={0} inputMode="numeric" value={quote.numWorkers ?? ""} onChange={(e) => onPatch({ numWorkers: e.target.value === "" ? null : parseInt(e.target.value, 10) })} placeholder="e.g. 2" required />
          </Field>
          <Field label="Estimated man-hours" htmlFor="manhours">
            <Input id="manhours" type="number" min={0} inputMode="numeric" value={quote.estimatedManHours ?? ""} onChange={(e) => onPatch({ estimatedManHours: e.target.value === "" ? null : parseInt(e.target.value, 10) })} placeholder="e.g. 16" required />
          </Field>
          <Field label="Working hours" htmlFor="hours" className="sm:col-span-2">
            <Input id="hours" value={quote.workingHours ?? ""} onChange={(e) => onPatch({ workingHours: e.target.value || null })} placeholder="e.g. 08:00 – 17:00, Mon–Fri" required />
          </Field>
          <Field label="Work schedule notes" htmlFor="sched" className="sm:col-span-2">
            <Textarea id="sched" rows={2} value={quote.scheduleNotes ?? ""} onChange={(e) => onPatch({ scheduleNotes: e.target.value || null })} placeholder="Customer access, sequencing, key milestones…" required />
          </Field>
        </div>
      </DetailToggle>
    </div>
  );
}

export function DetailToggle({
  label,
  defaultOpen = false,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 open:bg-transparent" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900">
        {label}
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}
