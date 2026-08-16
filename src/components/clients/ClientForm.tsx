"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Client } from "@prisma/client";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

export interface ClientFormValues {
  name: string;
  companyName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  county: string;
  postcode: string;
  phone: string;
  email: string;
  notes: string;
  emailChaserOptOut: boolean;
}

export function toFormValues(client?: Client): ClientFormValues {
  if (!client) return emptyValues;
  return fill(client);
}

const emptyValues: ClientFormValues = {
  name: "",
  companyName: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  county: "",
  postcode: "",
  phone: "",
  email: "",
  notes: "",
  emailChaserOptOut: false,
};

function fill(client: Client): ClientFormValues {
  return {
    name: client.name ?? "",
    companyName: client.companyName ?? "",
    addressLine1: client.addressLine1 ?? "",
    addressLine2: client.addressLine2 ?? "",
    city: client.city ?? "",
    county: client.county ?? "",
    postcode: client.postcode ?? "",
    phone: client.phone ?? "",
    email: client.email ?? "",
    notes: client.notes ?? "",
    emailChaserOptOut: client.emailChaserOptOut ?? false,
  };
}

export function ClientForm({
  clientId,
  initial,
  onSaved,
}: {
  clientId?: string;
  initial: ClientFormValues;
  onSaved?: (id: string) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState<ClientFormValues>(initial);
  const [error, setError] = useState<string | null>(null);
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

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErr(null);
    if (!form.name.trim()) {
      setError("Please enter the client's name.");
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
        const savedId = clientId ?? data?.client?.id;
        if (onSaved && savedId) onSaved(savedId);
        else {
          router.push("/clients");
          router.refresh();
        }
      } catch (e) {
        const fe = fieldErrors(e);
        if (fe) setFieldErr(fe);
        else setError(errorMessage(e, "Something went wrong saving the client."));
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
        <Input id="c-pc" invalid={!!fieldErr?.postcode} autoComplete="postal-code" value={form.postcode} onChange={(e) => set("postcode", e.target.value)} placeholder="BS1 4DJ" />
      </Field>
      <Field label="Phone" htmlFor="c-phone" optional error={fieldErr?.phone?.[0]}>
        <Input id="c-phone" invalid={!!fieldErr?.phone} type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="0117 496 0000" />
      </Field>
      <Field label="Email" htmlFor="c-email" optional className="sm:col-span-2" error={fieldErr?.email?.[0]}>
        <Input id="c-email" invalid={!!fieldErr?.email} type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="a.smith@example.co.uk" />
      </Field>
      <Field label="Notes" htmlFor="c-notes" optional className="sm:col-span-2" error={fieldErr?.notes?.[0]}>
        <Textarea id="c-notes" invalid={!!fieldErr?.notes} rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Access notes, preferences, payment history…" />
      </Field>

      <label htmlFor="c-chaser" className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 sm:col-span-2">
        <input
          id="c-chaser"
          type="checkbox"
          checked={form.emailChaserOptOut}
          onChange={(e) => set("emailChaserOptOut", e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          <span className="block text-sm font-medium text-slate-800">Stop payment chaser emails</span>
          <span className="block text-xs text-slate-500">
            Respects PECR/UK GDPR. When set, this client won&apos;t receive automated payment reminder (chaser) emails.
          </span>
        </span>
      </label>

      {error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">
          {error}
        </p>
      ) : null}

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