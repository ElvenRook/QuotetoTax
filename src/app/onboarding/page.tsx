"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, FileText, Send, Sparkles, UserPlus, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

const START_STEPS = [
  {
    icon: UserPlus,
    title: "Add a client",
    text: "Name, phone and email — enough to send a quotation by email or WhatsApp.",
  },
  {
    icon: FileText,
    title: "Write a quotation",
    text: "Line items, labour and markups are calculated for you. The AI can draft it from a chat.",
  },
  {
    icon: Send,
    title: "Send & track",
    text: "Email, WhatsApp or a 30-day share link. Accepted? Turn it into an invoice with one click.",
  },
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<"welcome" | "details">("welcome");
  const [expandDefaults, setExpandDefaults] = useState(false);

  const [form, setForm] = useState({
    name: "",
    contactName: "",
    phone: "",
    email: "",
    addressLine1: "",
    city: "",
    postcode: "",
    vatNumber: "",
    // defaults
    vatRatePct: "20",
    paymentTerms: "Payment due within 14 days of the quotation issue date.",
    validityDays: "30",
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Please enter your business name.");
      return;
    }
    startTransition(async () => {
      const vatBp = Math.round(parseFloat(form.vatRatePct || "0") * 100);
      const days = parseInt(form.validityDays || "30", 10);
      try {
        await clientApi("/api/business", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            contactName: form.contactName,
            phone: form.phone,
            email: form.email,
            addressLine1: form.addressLine1,
            city: form.city,
            postcode: form.postcode,
            vatNumber: form.vatNumber,
            vatRateBp: Number.isFinite(vatBp) && vatBp >= 0 ? vatBp : 2000,
            validityDays: Number.isFinite(days) && days > 0 ? days : 30,
            paymentTerms: form.paymentTerms,
          }),
        });
        router.push("/dashboard");
        router.refresh();
      } catch (e) {
        setError(errorMessage(e, "Something went wrong creating your business."));
      }
    });
  }

  if (step === "welcome") {
    return (
      <Card className="p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-700 text-white">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.8" />
              <path d="M9 14l2 2 4-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Welcome to Quotation Master</h1>
            <p className="text-sm text-slate-500">Quotations, invoices and reminders in one place.</p>
          </div>
        </div>

        <ol className="mt-6 space-y-3">
          {START_STEPS.map((s, i) => (
            <li key={s.title} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <s.icon className="size-4.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800">
                  <span className="mr-1.5 text-slate-400">{i + 1}.</span>
                  {s.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-wrap gap-2">
          {["AI drafting", "WhatsApp share links", "GDPR-friendly"].map((chip) => (
            <span key={chip} className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
              <Sparkles className="size-3" aria-hidden /> {chip}
            </span>
          ))}
        </div>

        <div className="mt-6">
          <Button type="button" onClick={() => setStep("details")} className="w-full" fullWidth>
            Get started <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 sm:p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Your business details</h1>
          <p className="mt-1 text-sm text-slate-500">
            These appear on your quotations. You can change them any time in Settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStep("welcome")}
          className="flex h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <ChevronDown className="size-4 rotate-90" aria-hidden /> Back
        </button>
      </div>

      <form onSubmit={submit} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Field label="Business name" htmlFor="name" className="sm:col-span-2">
          <Input id="name" required autoComplete="organization" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="ACME Electrical Ltd" />
        </Field>
        <Field label="Contact name" htmlFor="contactName" optional>
          <Input id="contactName" autoComplete="name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} placeholder="Jane Doe" />
        </Field>
        <Field label="Phone" htmlFor="phone" optional>
          <Input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="020 7946 0958" />
        </Field>
        <Field label="Email" htmlFor="email" optional className="sm:col-span-2">
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="hello@acmeelectrical.co.uk" />
        </Field>
        <Field label="Address line 1" htmlFor="add1" optional className="sm:col-span-2">
          <Input id="add1" autoComplete="address-line1" value={form.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} placeholder="12 High Street" />
        </Field>
        <Field label="City" htmlFor="city" optional>
          <Input id="city" autoComplete="address-level2" value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Leeds" />
        </Field>
        <Field label="Postcode" htmlFor="postcode" optional>
          <Input id="postcode" autoComplete="postal-code" value={form.postcode} onChange={(e) => set("postcode", e.target.value)} placeholder="LS1 2AA" />
        </Field>
        <Field label="VAT registration number" htmlFor="vat" optional hint="e.g. GB 123 4567 89">
          <Input id="vat" value={form.vatNumber} onChange={(e) => set("vatNumber", e.target.value)} placeholder="GB 123 4567 89" />
        </Field>

        <div className="sm:col-span-2">
          <button
            type="button"
            onClick={() => setExpandDefaults((v) => !v)}
            aria-expanded={expandDefaults}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Quotation defaults
            <ChevronDown className={cn("size-4 transition-transform", expandDefaults && "rotate-180")} aria-hidden />
          </button>

          {expandDefaults ? (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="VAT rate (%)" htmlFor="vatRate" hint="UK VAT is 20%">
                <Input id="vatRate" inputMode="decimal" value={form.vatRatePct} onChange={(e) => set("vatRatePct", e.target.value)} />
              </Field>
              <Field label="Quotes valid for (days)" htmlFor="validity" hint="Default 30 days">
                <Input id="validity" inputMode="numeric" value={form.validityDays} onChange={(e) => set("validityDays", e.target.value)} />
              </Field>
              <Field label="Default payment terms" htmlFor="terms" className="sm:col-span-2">
                <Textarea id="terms" rows={2} value={form.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} />
              </Field>
            </div>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={isPending} loadingLabel="Creating…" className="sm:col-span-2" fullWidth>
          Create business
        </Button>
      </form>
    </Card>
  );
}