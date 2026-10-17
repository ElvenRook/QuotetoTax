"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { AddressLookup, type AddressCandidate } from "@/components/ui/AddressLookup";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";
import { isLikelyPostcode } from "@/lib/distance";
import type { ClientFormValues } from "@/lib/client-form-values";
import { useToast } from "@/lib/use-toast";
import { cn } from "@/lib/cn";

export interface CustomFieldOption {
  id: string;
  name: string;
  type: string;
}

export interface TeamOption {
  id: string;
  name: string;
}

export function ClientForm({
  clientId,
  initial,
  customFields = [],
  teams = [],
  onSaved,
}: {
  clientId?: string;
  initial: ClientFormValues;
  customFields?: CustomFieldOption[];
  teams?: TeamOption[];
  onSaved?: (id: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<ClientFormValues>(initial);
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const [isPending, startTransition] = useTransition();

  function set<K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    if (fieldErr?.[key]) {
      setFieldErr((fe) => {
        if (!fe) return fe;
        const next = { ...fe };
        delete next[key];
        return Object.keys(next).length > 0 ? next : null;
      });
    }
  }

  function setCustomValue(fieldId: string, value: string) {
    setForm((f) => ({ ...f, customValues: { ...f.customValues, [fieldId]: value } }));
  }

  function toggleTeam(teamId: string) {
    setForm((f) => {
      const current = f.teamIds;
      const next = current.includes(teamId)
        ? current.filter((id) => id !== teamId)
        : [...current, teamId];
      return { ...f, teamIds: next };
    });
  }

  /** Autofill address parts from a picked search candidate (nothing saved yet). */
  function applyAddress(candidate: AddressCandidate) {
    setForm((f) => ({
      ...f,
      addressLine1: candidate.line1 || f.addressLine1,
      addressLine2: candidate.line2 ?? f.addressLine2,
      city: candidate.city ?? f.city,
      county: candidate.county ?? f.county,
      postcode: candidate.postcode ?? f.postcode,
    }));
    toast.success("Address filled in — check it before saving.");
  }

  /**
   * Postcode-only convenience: on blur of a valid full postcode, fill empty
   * city/county/postcode from Postcodes.io. Never overwrites typed values.
   */
  async function enrichFromPostcode() {
    const pc = form.postcode.trim();
    if (!isLikelyPostcode(pc)) return;
    if (form.city.trim() && form.county.trim()) return; // nothing to fill
    try {
      const data = await clientApi<{ results: AddressCandidate[] }>(
        `/api/address-search?q=${encodeURIComponent(pc)}`,
      );
      const hit = data.results?.[0];
      if (!hit) return;
      setForm((f) => ({
        ...f,
        city: f.city.trim() ? f.city : (hit.city ?? f.city),
        county: f.county.trim() ? f.county : (hit.county ?? f.county),
        postcode: f.postcode.trim() ? f.postcode : (hit.postcode ?? f.postcode),
      }));
    } catch {
      // Non-critical convenience — silent fallback to manual entry
    }
  }

  async function saveTeamAssignments(clientId: string) {
    try {
      await clientApi(`/api/clients/${clientId}/teams`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamIds: form.teamIds }),
      });
    } catch {
      // Team assignment is non-critical — don't block the save
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setFieldErr(null);
    if (!form.name.trim()) {
      toast.error("Please enter the client's name.");
      return;
    }
    const method = clientId ? "PATCH" : "POST";
    const url = clientId ? `/api/clients/${clientId}` : "/api/clients";
    startTransition(async () => {
      try {
        const data = await clientApi<{ client?: { id: string } }>(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
        // Save team assignments if we have teams to assign
        const savedId = clientId ?? data?.client?.id;
        if (savedId && teams.length > 0) {
          await saveTeamAssignments(savedId);
        }
        toast.success("Client saved successfully");
        if (onSaved && savedId) onSaved(savedId);
        else {
          router.push("/clients");
          router.refresh();
        }
      } catch (e) {
        const fe = fieldErrors(e);
        if (fe) setFieldErr(fe);
        else toast.error(errorMessage(e, "Something went wrong saving the client."));
      }
    });
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
      <Field label="Client name" htmlFor="c-name" className="sm:col-span-2" error={fieldErr?.name?.[0]}>
        <Input id="c-name" required autoComplete="name" invalid={!!fieldErr?.name} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Mr A. Smith" />
      </Field>
      <Field label="Company name" htmlFor="c-company" optional className="sm:col-span-2" error={fieldErr?.companyName?.[0]}>
        <Input id="c-company" invalid={!!fieldErr?.companyName} autoComplete="organization" value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="Smith Properties Ltd" />
      </Field>
      <div className="rounded-lg border border-dashed border-slate-200 p-3 dark:border-zinc-700 sm:col-span-2">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
          Find address (optional)
        </p>
        <AddressLookup onSelect={applyAddress} />
      </div>
      <Field label="Address line 1" htmlFor="c-a1" optional className="sm:col-span-2" error={fieldErr?.addressLine1?.[0]}>
        <Input id="c-a1" invalid={!!fieldErr?.addressLine1} autoComplete="address-line1" value={form.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} placeholder="14 Rosewood Avenue" />
      </Field>
      <Field label="Address line 2" htmlFor="c-a2" optional className="sm:col-span-2" error={fieldErr?.addressLine2?.[0]}>
        <Input id="c-a2" invalid={!!fieldErr?.addressLine2} autoComplete="address-line2" value={form.addressLine2} onChange={(e) => set("addressLine2", e.target.value)} />
      </Field>
      <Field label="City" htmlFor="c-city" optional error={fieldErr?.city?.[0]}>
        <Input id="c-city" invalid={!!fieldErr?.city} autoComplete="address-level2" value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Bristol" />
      </Field>
      <Field label="County" htmlFor="c-county" optional error={fieldErr?.county?.[0]}>
        <Input id="c-county" invalid={!!fieldErr?.county} autoComplete="address-level1" value={form.county} onChange={(e) => set("county", e.target.value)} placeholder="Somerset" />
      </Field>
      <Field label="Postcode" htmlFor="c-pc" optional error={fieldErr?.postcode?.[0]}>
        <Input id="c-pc" invalid={!!fieldErr?.postcode} autoComplete="postal-code" value={form.postcode} onChange={(e) => set("postcode", e.target.value)} onBlur={() => void enrichFromPostcode()} placeholder="BS1 4DJ" />
      </Field>
      <Field label="Phone" htmlFor="c-phone" optional error={fieldErr?.phone?.[0]}>
        <Input id="c-phone" invalid={!!fieldErr?.phone} type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="0117 496 0000" />
      </Field>
      <Field label="Mobile" htmlFor="c-mobile" optional error={fieldErr?.mobile?.[0]}>
        <Input id="c-mobile" invalid={!!fieldErr?.mobile} type="tel" autoComplete="tel" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} placeholder="07700 900000 (WhatsApp)" />
      </Field>
      <Field label="Email" htmlFor="c-email" optional error={fieldErr?.email?.[0]}>
        <Input id="c-email" invalid={!!fieldErr?.email} type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="a.smith@example.co.uk" />
      </Field>
      <Field label="Website" htmlFor="c-website" optional className="sm:col-span-2" error={fieldErr?.website?.[0]}>
        <Input id="c-website" invalid={!!fieldErr?.website} type="url" inputMode="url" autoComplete="url" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="smithproperties.co.uk" />
      </Field>
      <Field label="VAT number" htmlFor="c-vat" optional error={fieldErr?.vatNumber?.[0]}>
        <Input id="c-vat" invalid={!!fieldErr?.vatNumber} value={form.vatNumber} onChange={(e) => set("vatNumber", e.target.value)} placeholder="GB123 4567 89" />
      </Field>
      <Field label="Notes" htmlFor="c-notes" optional className="sm:col-span-2" error={fieldErr?.notes?.[0]}>
        <Textarea id="c-notes" invalid={!!fieldErr?.notes} rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Access notes, preferences, payment history…" />
      </Field>

      {customFields.length > 0 ? (
        <div className="space-y-4 border-t border-slate-100 pt-4 sm:col-span-2">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Extra details</h2>
          {customFields.map((f) => (
            <Field key={f.id} label={f.name} htmlFor={`cf-${f.id}`} optional>
              <Input
                id={`cf-${f.id}`}
                type={f.type === "DATE" ? "date" : f.type === "PHONE" ? "tel" : f.type === "LINK" ? "url" : "text"}
                inputMode={f.type === "PHONE" ? "tel" : f.type === "LINK" ? "url" : "text"}
                value={form.customValues[f.id] ?? ""}
                onChange={(e) => setCustomValue(f.id, e.target.value)}
              />
            </Field>
          ))}
        </div>
      ) : null}

      {teams.length > 0 ? (
        <div className="space-y-3 border-t border-slate-100 pt-4 sm:col-span-2">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Team assignment</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Assign this client to one or more teams. When a team is active, only clients assigned to that team are shown.
          </p>
          <div className="flex flex-wrap gap-2">
            {teams.map((team) => {
              const selected = form.teamIds.includes(team.id);
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => toggleTeam(team.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
                    selected
                      ? "border-primary-300 bg-primary-50 text-primary-800 dark:text-primary-300"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                  )}
                >
                  {selected ? <Check className="size-3.5" aria-hidden /> : null}
                  {team.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <label htmlFor="c-chaser" className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
        <input
          id="c-chaser"
          type="checkbox"
          checked={form.emailChaserOptOut}
          onChange={(e) => set("emailChaserOptOut", e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          <span className="block text-sm font-medium text-slate-800 dark:text-zinc-200">Stop payment chaser emails</span>
          <span className="block text-xs text-slate-500 dark:text-zinc-400">
            Respects PECR/UK GDPR. When set, this client won&apos;t receive payment reminder (chaser) emails.
          </span>
        </span>
      </label>

      <label htmlFor="c-sms-chaser" className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
        <input
          id="c-sms-chaser"
          type="checkbox"
          checked={form.smsChaserOptOut}
          onChange={(e) => set("smsChaserOptOut", e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          <span className="block text-sm font-medium text-slate-800 dark:text-zinc-200">Stop reminder text messages</span>
          <span className="block text-xs text-slate-500 dark:text-zinc-400">
            When set, this client won&apos;t receive payment chasers, quote follow-ups or appointment reminders by SMS.
          </span>
        </span>
      </label>

      <label htmlFor="c-portal" className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
        <input
          id="c-portal"
          type="checkbox"
          checked={form.portalEnabled}
          onChange={(e) => set("portalEnabled", e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          <span className="block text-sm font-medium text-slate-800 dark:text-zinc-200">Enable client portal access</span>
          <span className="block text-xs text-slate-500 dark:text-zinc-400">
            When set, this client can sign in via a magic link to view their quotations, invoices and jobs.
          </span>
        </span>
      </label>

      <div className="flex gap-3 sm:col-span-2">
        <Button type="submit" loading={isPending} loadingLabel="Saving…">
          {clientId ? "Save changes" : "Add client"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}