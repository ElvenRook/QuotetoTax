"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, SlidersHorizontal, FileText, Landmark, Check, ShieldCheck, ReceiptText, ShieldEllipsis, Sparkles, RefreshCw } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select, PercentInput, MoneyInput } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { LogoUploader } from "@/components/settings/LogoUploader";
import { PrivacySection } from "@/components/settings/PrivacySection";
import { EmailStatusCard } from "@/components/settings/EmailStatusCard";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

type Section = "profile" | "defaults" | "terms" | "bank" | "privacy";

interface BusinessData {
  business: {
    id: string;
    name: string;
    contactName: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    county: string | null;
    postcode: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    registrationNo: string | null;
    vatNumber: string | null;
  };
  settings: {
    vatRateBp: number;
    paymentTerms: string;
    validityDays: number;
    defaultLabourMarkupBp: number;
    defaultMaterialMarkupBp: number;
    defaultOverheadPctBp: number;
    defaultProfitPctBp: number;
    defaultContingencyPctBp: number;
    defaultDiscountType: string;
    defaultDiscountValueBp: number;
    defaultLabourRatePence: string | null;
    defaultTermsAndConditions: string;
    bankDetailsJson: string | null;
    quoteNumberFormat: string;
    businessHours: string | null;
    defaultEmailSubject: string;
    defaultEmailMessage: string;
    isVatRegistered: boolean;
    invoiceNumberFormat: string;
    creditNoteNumberFormat: string;
    defaultInvoicePaymentTerms: string;
    defaultInvoicePaymentDays: number;
    statutoryInterestBaseRateBp: number;
    aiPrivacyMode: boolean;
    recurringInvoiceRemindDays: number;
  };
}

export function Settings() {
  const router = useRouter();
  const [section, setSection] = useState<Section>("profile");
  const [data, setData] = useState<BusinessData | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [profile, setProfile] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<Record<string, string | number | boolean | null>>({});
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);

  const load = useCallback(() => {
    clientApi<BusinessData>("/api/business")
      .then((d) => {
        setData(d);
        setError(null);
        setProfile({
          name: d.business.name,
          contactName: d.business.contactName ?? "",
          addressLine1: d.business.addressLine1 ?? "",
          addressLine2: d.business.addressLine2 ?? "",
          city: d.business.city ?? "",
          county: d.business.county ?? "",
          postcode: d.business.postcode ?? "",
          phone: d.business.phone ?? "",
          email: d.business.email ?? "",
          website: d.business.website ?? "",
          registrationNo: d.business.registrationNo ?? "",
          vatNumber: d.business.vatNumber ?? "",
        });
        setSettings({
          vatRateBp: d.settings.vatRateBp,
          paymentTerms: d.settings.paymentTerms,
          validityDays: d.settings.validityDays,
          defaultLabourMarkupBp: d.settings.defaultLabourMarkupBp,
          defaultMaterialMarkupBp: d.settings.defaultMaterialMarkupBp,
          defaultOverheadPctBp: d.settings.defaultOverheadPctBp,
          defaultProfitPctBp: d.settings.defaultProfitPctBp,
          defaultContingencyPctBp: d.settings.defaultContingencyPctBp,
          defaultDiscountType: d.settings.defaultDiscountType,
          defaultDiscountValueBp: d.settings.defaultDiscountValueBp,
          defaultLabourRatePence: d.settings.defaultLabourRatePence,
          defaultTermsAndConditions: d.settings.defaultTermsAndConditions,
          bankDetailsJson: d.settings.bankDetailsJson,
          quoteNumberFormat: d.settings.quoteNumberFormat,
          businessHours: d.settings.businessHours ?? "",
          defaultEmailSubject: d.settings.defaultEmailSubject,
          defaultEmailMessage: d.settings.defaultEmailMessage,
          isVatRegistered: d.settings.isVatRegistered,
          invoiceNumberFormat: d.settings.invoiceNumberFormat,
          creditNoteNumberFormat: d.settings.creditNoteNumberFormat,
          defaultInvoicePaymentTerms: d.settings.defaultInvoicePaymentTerms,
          defaultInvoicePaymentDays: d.settings.defaultInvoicePaymentDays,
          statutoryInterestBaseRateBp: d.settings.statutoryInterestBaseRateBp,
          aiPrivacyMode: d.settings.aiPrivacyMode,
          recurringInvoiceRemindDays: d.settings.recurringInvoiceRemindDays,
        });
      })
      .catch((e) => {
        setError(errorMessage(e, "Failed to load settings"));
      });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
        {error ? (
          <div className="mt-6 rounded-lg bg-red-50 px-4 py-8 text-center">
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
            <Button
              variant="secondary"
              size="md"
              className="mt-3"
              onClick={() => {
                setError(null);
                void load();
              }}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
      </div>
    );
  }

  const setP = (k: string, v: string) => setProfile((p) => ({ ...p, [k]: v }));
  const setS = (k: string, v: string | number | boolean | null) => setSettings((s) => ({ ...s, [k]: v }));

  // 0 is a legitimate value (e.g. 0% VAT for a non-VAT-registered business, or a
  // BoE base rate of 0%) — only fall back to the default when the input is empty/invalid.
  const numOr = (v: unknown, fallback: number): number => {
    if (v === "" || v === null || v === undefined) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    setFieldErr(null);

    const body: Record<string, unknown> = {
      name: profile.name?.trim(),
      contactName: profile.contactName || null,
      addressLine1: profile.addressLine1 || null,
      addressLine2: profile.addressLine2 || null,
      city: profile.city || null,
      county: profile.county || null,
      postcode: profile.postcode || null,
      phone: profile.phone || null,
      email: profile.email || null,
      website: profile.website || null,
      registrationNo: profile.registrationNo || null,
      vatNumber: profile.vatNumber || null,
      // settings
      vatRateBp: numOr(settings.vatRateBp, 2000),
      validityDays: numOr(settings.validityDays, 30),
      defaultLabourMarkupBp: numOr(settings.defaultLabourMarkupBp, 0),
      defaultMaterialMarkupBp: numOr(settings.defaultMaterialMarkupBp, 0),
      defaultOverheadPctBp: numOr(settings.defaultOverheadPctBp, 0),
      defaultProfitPctBp: numOr(settings.defaultProfitPctBp, 0),
      defaultContingencyPctBp: numOr(settings.defaultContingencyPctBp, 0),
      defaultDiscountType: settings.defaultDiscountType || "PERCENT",
      defaultDiscountValueBp: numOr(settings.defaultDiscountValueBp, 0),
      defaultLabourRatePence: settings.defaultLabourRatePence
        ? Number(settings.defaultLabourRatePence)
        : null,
      defaultTermsAndConditions: settings.defaultTermsAndConditions,
      bankDetailsJson: settings.bankDetailsJson,
      quoteNumberFormat: settings.quoteNumberFormat,
      businessHours: settings.businessHours || null,
      defaultEmailSubject: settings.defaultEmailSubject,
      defaultEmailMessage: settings.defaultEmailMessage,
      paymentTerms: settings.paymentTerms,
      isVatRegistered: Boolean(settings.isVatRegistered),
      invoiceNumberFormat: settings.invoiceNumberFormat,
      creditNoteNumberFormat: settings.creditNoteNumberFormat,
      defaultInvoicePaymentTerms: settings.defaultInvoicePaymentTerms,
      defaultInvoicePaymentDays: numOr(settings.defaultInvoicePaymentDays, 30),
      statutoryInterestBaseRateBp: numOr(settings.statutoryInterestBaseRateBp, 500),
      aiPrivacyMode: Boolean(settings.aiPrivacyMode),
      recurringInvoiceRemindDays: numOr(settings.recurringInvoiceRemindDays, 3),
    };

    try {
      await clientApi("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setSaved(true);
      router.refresh();
    } catch (e) {
      const fe = fieldErrors(e);
      if (fe) setFieldErr(fe);
      else setError(errorMessage(e, "Could not save settings"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
      <p className="mt-1 text-sm text-slate-500">
        These appear on your quotations and emails. Changes apply to new quotations.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex flex-wrap gap-2 lg:flex-col" aria-label="Settings sections">
          {([
            ["profile", "Business profile", Building2],
            ["defaults", "Quotation & invoice defaults", SlidersHorizontal],
            ["terms", "Terms & email", FileText],
            ["bank", "Bank details", Landmark],
            ["privacy", "Data & privacy", ShieldEllipsis],
          ] as Array<[Section, string, typeof Building2]>).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              aria-current={section === key ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                section === key
                  ? "bg-primary-50 text-primary-800"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
          <Link
            href="/settings/security"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <ShieldCheck className="size-4" aria-hidden />
            Account security
          </Link>
          <Link
            href="/onboarding"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <Sparkles className="size-4" aria-hidden />
            First-run setup
          </Link>
        </nav>

        <Card className="p-5 sm:p-6">
          <form onSubmit={submit} noValidate>
            {section === "profile" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <LogoUploader />
                <Field label="Business name" htmlFor="name" className="sm:col-span-2">
                  <Input id="name" required autoComplete="organization" value={profile.name ?? ""} onChange={(e) => setP("name", e.target.value)} />
                </Field>
                <Field label="Contact name" htmlFor="contactName" optional>
                  <Input id="contactName" autoComplete="name" value={profile.contactName ?? ""} onChange={(e) => setP("contactName", e.target.value)} />
                </Field>
                <Field label="Phone" htmlFor="phone" optional>
                  <Input id="phone" type="tel" autoComplete="tel" value={profile.phone ?? ""} onChange={(e) => setP("phone", e.target.value)} />
                </Field>
                <Field label="Email" htmlFor="email" optional className="sm:col-span-2">
                  <Input id="email" type="email" autoComplete="email" value={profile.email ?? ""} onChange={(e) => setP("email", e.target.value)} />
                </Field>
                <Field label="Website" htmlFor="website" optional className="sm:col-span-2">
                  <Input id="website" type="url" autoComplete="url" value={profile.website ?? ""} onChange={(e) => setP("website", e.target.value)} placeholder="https://…" />
                </Field>
                <Field label="Address line 1" htmlFor="a1" optional className="sm:col-span-2">
                  <Input id="a1" autoComplete="address-line1" value={profile.addressLine1 ?? ""} onChange={(e) => setP("addressLine1", e.target.value)} />
                </Field>
                <Field label="Address line 2" htmlFor="a2" optional className="sm:col-span-2">
                  <Input id="a2" autoComplete="address-line2" value={profile.addressLine2 ?? ""} onChange={(e) => setP("addressLine2", e.target.value)} />
                </Field>
                <Field label="City" htmlFor="city" optional>
                  <Input id="city" autoComplete="address-level2" value={profile.city ?? ""} onChange={(e) => setP("city", e.target.value)} />
                </Field>
                <Field label="County" htmlFor="county" optional>
                  <Input id="county" value={profile.county ?? ""} onChange={(e) => setP("county", e.target.value)} />
                </Field>
                <Field label="Postcode" htmlFor="postcode" optional>
                  <Input id="postcode" autoComplete="postal-code" value={profile.postcode ?? ""} onChange={(e) => setP("postcode", e.target.value)} />
                </Field>
                <Field label="Company / registration number" htmlFor="regno" optional hint="e.g. Companies House number">
                  <Input id="regno" value={profile.registrationNo ?? ""} onChange={(e) => setP("registrationNo", e.target.value)} />
                </Field>
                <Field label="VAT registration number" htmlFor="vat" optional className="sm:col-span-2">
                  <Input id="vat" value={profile.vatNumber ?? ""} onChange={(e) => setP("vatNumber", e.target.value)} placeholder="GB 123 4567 89" />
                </Field>
              </div>
            ) : null}

            {section === "defaults" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="VAT rate (%)" htmlFor="vatRate" hint="UK VAT is 20%">
                  <PercentInput id="vatRate" valueBp={settings.vatRateBp === "" ? null : numOr(settings.vatRateBp, 2000)} onChange={(bp) => setS("vatRateBp", bp === null ? "" : String(bp))} />
                </Field>
                <Field label="Quotes valid for (days)" htmlFor="validity" hint="Default 30 days">
                  <Input id="validity" inputMode="numeric" value={String(settings.validityDays ?? 30)} onChange={(e) => setS("validityDays", e.target.value)} />
                </Field>
                <Field label="Default labour markup (%)" htmlFor="lm" optional>
                  <PercentInput id="lm" valueBp={Number(settings.defaultLabourMarkupBp) || 0} onChange={(bp) => setS("defaultLabourMarkupBp", bp ?? 0)} />
                </Field>
                <Field label="Default material markup (%)" htmlFor="mm" optional>
                  <PercentInput id="mm" valueBp={Number(settings.defaultMaterialMarkupBp) || 0} onChange={(bp) => setS("defaultMaterialMarkupBp", bp ?? 0)} />
                </Field>
                <Field label="Default overhead (%)" htmlFor="oh" optional>
                  <PercentInput id="oh" valueBp={Number(settings.defaultOverheadPctBp) || 0} onChange={(bp) => setS("defaultOverheadPctBp", bp ?? 0)} />
                </Field>
                <Field label="Default profit (%)" htmlFor="pf" optional>
                  <PercentInput id="pf" valueBp={Number(settings.defaultProfitPctBp) || 0} onChange={(bp) => setS("defaultProfitPctBp", bp ?? 0)} />
                </Field>
                <Field label="Default contingency (%)" htmlFor="ct" optional>
                  <PercentInput id="ct" valueBp={Number(settings.defaultContingencyPctBp) || 0} onChange={(bp) => setS("defaultContingencyPctBp", bp ?? 0)} />
                </Field>
                <Field label="Default discount type" htmlFor="dt">
                  <Select id="dt" value={String(settings.defaultDiscountType ?? "PERCENT")} onChange={(e) => setS("defaultDiscountType", e.target.value)}>
                    <option value="PERCENT">Percentage (%)</option>
                    <option value="FIXED">Fixed amount (£)</option>
                  </Select>
                </Field>
                <Field label="Default discount value" htmlFor="dv" optional hint={String(settings.defaultDiscountType ?? "PERCENT") === "FIXED" ? "In pounds and pence, e.g. 25.00" : "As a percentage, e.g. 5"}>
                  {String(settings.defaultDiscountType ?? "PERCENT") === "FIXED" ? (
                    <MoneyInput
                      id="dv"
                      valuePence={settings.defaultDiscountValueBp === "" ? null : numOr(settings.defaultDiscountValueBp, 0)}
                      onChange={(pence) => setS("defaultDiscountValueBp", pence === null ? "" : String(pence))}
                    />
                  ) : (
                    <PercentInput
                      id="dv"
                      valueBp={settings.defaultDiscountValueBp === "" ? null : numOr(settings.defaultDiscountValueBp, 0)}
                      onChange={(bp) => setS("defaultDiscountValueBp", bp === null ? "" : String(bp))}
                    />
                  )}
                </Field>
                <Field label="Default labour rate (£/hr)" htmlFor="lr" optional hint="Pre-fill the hourly rate for new labour line items.">
                  <MoneyInput
                    id="lr"
                    valuePence={settings.defaultLabourRatePence ? Number(settings.defaultLabourRatePence) : null}
                    onChange={(pence) => setS("defaultLabourRatePence", pence === null ? "" : String(pence))}
                  />
                </Field>
                <Field label="Quote number format" htmlFor="qf" className="sm:col-span-2" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique (HMRC requirement) — do not include client names or personal data.">
                  <Input id="qf" value={String(settings.quoteNumberFormat ?? "QT-{SEQ:5}-{YYYY}")} onChange={(e) => setS("quoteNumberFormat", e.target.value)} />
                </Field>
                <Field label="Hours of business" htmlFor="bh" className="sm:col-span-2" optional hint="Shown on your quotation PDF, e.g. Mon–Fri 9am–5pm">
                  <Input id="bh" value={String(settings.businessHours ?? "")} onChange={(e) => setS("businessHours", e.target.value)} />
                </Field>
                <Field label="Default payment terms" htmlFor="pt" className="sm:col-span-2">
                  <Textarea id="pt" rows={2} value={String(settings.paymentTerms ?? "")} onChange={(e) => setS("paymentTerms", e.target.value)} />
                </Field>
                <div className="sm:col-span-2">
                  <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
                    <ReceiptText className="size-4 text-primary-600" aria-hidden /> Invoice defaults
                  </h3>
                </div>
                <Field label="VAT registered" htmlFor="vatReg" className="sm:col-span-2" hint="When on, your VAT number appears on invoices and VAT is charged at your rate.">
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input id="vatReg" type="checkbox" checked={Boolean(settings.isVatRegistered)} onChange={(e) => setS("isVatRegistered", e.target.checked)} className="mt-1 size-4" />
                    <span>This business is registered for VAT</span>
                  </label>
                </Field>
                <Field label="Invoice number format" htmlFor="inff" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique (HMRC requirement) — do not include client names or personal data.">
                  <Input id="inff" value={String(settings.invoiceNumberFormat ?? "INV-{SEQ:5}-{YYYY}")} onChange={(e) => setS("invoiceNumberFormat", e.target.value)} />
                </Field>
                <Field label="Credit note number format" htmlFor="cnff" hint="Placeholders: {SEQ:5} zero-padded sequence, {YYYY}, {YY}, {MM}. Must stay sequential and unique — do not include client names or personal data.">
                  <Input id="cnff" value={String(settings.creditNoteNumberFormat ?? "CN-{SEQ:5}-{YYYY}")} onChange={(e) => setS("creditNoteNumberFormat", e.target.value)} />
                </Field>
                <Field label="Default payment due (days)" htmlFor="ipd" hint="How long clients have to pay, e.g. 30">
                  <Input id="ipd" inputMode="numeric" value={String(settings.defaultInvoicePaymentDays ?? 30)} onChange={(e) => setS("defaultInvoicePaymentDays", e.target.value)} />
                </Field>
                <Field label="Default invoice payment terms" htmlFor="ipt" className="sm:col-span-2" hint="Shown on the invoice, e.g. 'Payment due within 30 days.'">
                  <Textarea id="ipt" rows={2} value={String(settings.defaultInvoicePaymentTerms ?? "")} onChange={(e) => setS("defaultInvoicePaymentTerms", e.target.value)} />
                </Field>
                <Field label="Statutory interest base rate (BoE, %)" htmlFor="irb" className="sm:col-span-2" hint="Base rate used when a B2B invoice goes overdue; the Late Payment Act adds 8%.">
                  <PercentInput id="irb" valueBp={settings.statutoryInterestBaseRateBp === "" ? null : numOr(settings.statutoryInterestBaseRateBp, 500)} onChange={(bp) => setS("statutoryInterestBaseRateBp", bp === null ? "" : String(bp))} />
                </Field>
                <div className="sm:col-span-2">
                  <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
                    <RefreshCw className="size-4 text-primary-600" aria-hidden /> Recurring invoice defaults
                  </h3>
                </div>
                <Field label="Remind days before" htmlFor="rid" hint="How many days before the next run to show a reminder on the dashboard and calendar.">
                  <Input id="rid" type="number" min={0} max={30} value={String(settings.recurringInvoiceRemindDays ?? 3)} onChange={(e) => setS("recurringInvoiceRemindDays", e.target.value)} />
                </Field>
              </div>
            ) : null}

            {section === "terms" ? (
              <div className="grid grid-cols-1 gap-4">
                <EmailStatusCard businessEmail={data?.business?.email ?? ""} />
                <Field label="Standard terms and conditions" htmlFor="tc" hint="Printed at the foot of every quotation PDF.">
                  <Textarea id="tc" rows={5} value={String(settings.defaultTermsAndConditions ?? "")} onChange={(e) => setS("defaultTermsAndConditions", e.target.value)} />
                </Field>
                <Field label="Email subject" htmlFor="es" hint="Placeholders: {QUOTE_NUMBER}, {CLIENT_NAME}, {BUSINESS_NAME}">
                  <Input id="es" value={String(settings.defaultEmailSubject ?? "Your quotation {QUOTE_NUMBER}")} onChange={(e) => setS("defaultEmailSubject", e.target.value)} />
                </Field>
                <Field label="Email message" htmlFor="em" hint="Body used when sending a quotation by email. Same placeholders apply.">
                  <Textarea id="em" rows={6} value={String(settings.defaultEmailMessage ?? "")} onChange={(e) => setS("defaultEmailMessage", e.target.value)} />
                </Field>
              </div>
            ) : null}

            {section === "bank" ? (
              <BankDetailsEditor value={String(settings.bankDetailsJson ?? "")} onChange={(v) => setS("bankDetailsJson", v)} />
            ) : null}

            {section === "privacy" ? <PrivacySection aiPrivacyMode={Boolean(settings.aiPrivacyMode)} onChangeAiPrivacyMode={(v) => setS("aiPrivacyMode", v)} /> : null}

            {error ? (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : null}
            {fieldErr && Object.keys(fieldErr).length > 0 ? (
              <div role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                <p className="font-medium">Check the following before saving:</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {Object.entries(fieldErr).map(([key, messages]) =>
                    messages.map((m, i) => (
                      <li key={`${key}-${i}`}>
                        {key}: {m}
                      </li>
                    )),
                  )}
                </ul>
              </div>
            ) : null}
            {saved ? (
              <p className="mt-4 flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
                <Check className="size-4" aria-hidden /> Settings saved.
              </p>
            ) : null}

            <div className="mt-6">
              <Button type="submit" loading={saving} loadingLabel="Saving…">
                Save settings
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

function BankDetailsEditor({ value, onChange }: { value: string; onChange: (json: string) => void }) {
  const [rows, setRows] = useState<Array<{ label: string; value: string }>>(() => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map((r) => ({ label: r.label ?? "", value: r.value ?? "" })) : [{ label: "", value: "" }];
    } catch {
      return [{ label: "", value: "" }];
    }
  });

  function update(idx: number, key: "label" | "value", v: string) {
    const next = rows.map((r, i) => (i === idx ? { ...r, [key]: v } : r));
    setRows(next);
    onChange(JSON.stringify(next.filter((r) => r.label || r.value)));
  }

  function addRow() {
    const next = [...rows, { label: "", value: "" }];
    setRows(next);
    onChange(JSON.stringify(next.filter((r) => r.label || r.value)));
  }

  function removeRow(idx: number) {
    const next = rows.filter((_, i) => i !== idx);
    setRows(next.length ? next : [{ label: "", value: "" }]);
    onChange(JSON.stringify(next.filter((r) => r.label || r.value)));
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-slate-800">Bank details</h3>
      <p className="mt-1 text-sm text-slate-500">
        Shown on your quotation PDF. E.g. sort code, account number, reference.
      </p>
      <div className="mt-4 space-y-3">
        {rows.map((row, i) => (
          <div key={i} className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Bank detail label"
              placeholder="Label (e.g. Sort code)"
              value={row.label}
              onChange={(e) => update(i, "label", e.target.value)}
              className="sm:w-56"
            />
            <Input
              aria-label="Bank detail value"
              placeholder="Value (e.g. 12-34-56)"
              value={row.value}
              onChange={(e) => update(i, "value", e.target.value)}
            />
            <button
              type="button"
              onClick={() => removeRow(i)}
              className="flex h-11 shrink-0 items-center self-start rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 sm:self-auto"
              aria-label="Remove bank detail"
            >
              Remove
            </button>
          </div>
        ))}
        <button type="button" onClick={addRow} className="text-sm font-medium text-primary-700 hover:text-primary-800">
          + Add bank detail
        </button>
      </div>
    </div>
  );
}
