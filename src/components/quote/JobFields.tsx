"use client";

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
        />
      </Field>

      <DetailToggle label="Site & timing details" defaultOpen={Boolean(quote.siteAddressLine1 || quote.startDate)}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Site address line 1" htmlFor="site-a1" optional className="sm:col-span-2">
            <Input id="site-a1" value={quote.siteAddressLine1 ?? ""} onChange={(e) => onPatch({ siteAddressLine1: e.target.value || null })} placeholder="Site address if different from client" />
          </Field>
          <Field label="Site city" htmlFor="site-city" optional>
            <Input id="site-city" value={quote.siteCity ?? ""} onChange={(e) => onPatch({ siteCity: e.target.value || null })} />
          </Field>
          <Field label="Site postcode" htmlFor="site-pc" optional>
            <Input id="site-pc" value={quote.sitePostcode ?? ""} onChange={(e) => onPatch({ sitePostcode: e.target.value || null })} />
          </Field>
          <Field label="Site contact" htmlFor="site-contact" optional>
            <Input id="site-contact" value={quote.siteContact ?? ""} onChange={(e) => onPatch({ siteContact: e.target.value || null })} placeholder="Who to see on site" />
          </Field>
          <Field label="Estimated start date" htmlFor="start" optional>
            <Input id="start" type="date" value={toISODate(quote.startDate ? new Date(quote.startDate) : null)} onChange={(e) => onPatch({ startDate: e.target.value || null })} />
          </Field>
          <Field label="Estimated completion date" htmlFor="complete" optional>
            <Input id="complete" type="date" value={toISODate(quote.completionDate ? new Date(quote.completionDate) : null)} onChange={(e) => onPatch({ completionDate: e.target.value || null })} />
          </Field>
          <Field label="Number of workers" htmlFor="workers" optional>
            <Input id="workers" type="number" min={0} inputMode="numeric" value={quote.numWorkers ?? ""} onChange={(e) => onPatch({ numWorkers: e.target.value === "" ? null : parseInt(e.target.value, 10) })} placeholder="e.g. 2" />
          </Field>
          <Field label="Estimated man-hours" htmlFor="manhours" optional>
            <Input id="manhours" type="number" min={0} inputMode="numeric" value={quote.estimatedManHours ?? ""} onChange={(e) => onPatch({ estimatedManHours: e.target.value === "" ? null : parseInt(e.target.value, 10) })} placeholder="e.g. 16" />
          </Field>
          <Field label="Working hours" htmlFor="hours" optional className="sm:col-span-2">
            <Input id="hours" value={quote.workingHours ?? ""} onChange={(e) => onPatch({ workingHours: e.target.value || null })} placeholder="e.g. 08:00 – 17:00, Mon–Fri" />
          </Field>
          <Field label="Work schedule notes" htmlFor="sched" optional className="sm:col-span-2">
            <Textarea id="sched" rows={2} value={quote.scheduleNotes ?? ""} onChange={(e) => onPatch({ scheduleNotes: e.target.value || null })} placeholder="Customer access, sequencing, key milestones…" />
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
  return (
    <details className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 open:bg-transparent" open={defaultOpen}>
      <summary className="cursor-pointer select-none px-3 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900">
        {label}
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}