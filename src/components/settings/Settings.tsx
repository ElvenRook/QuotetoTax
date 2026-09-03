"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, SlidersHorizontal, FileText, Landmark, Check, ShieldCheck, ReceiptText, ShieldEllipsis, Sparkles, RefreshCw, CalendarDays, Bell } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select, PercentInput, MoneyInput } from "@/components/ui/inputs";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";
import { Field } from "@/components/ui/Field";
import { LogoUploader } from "@/components/settings/LogoUploader";
import { PrivacySection } from "@/components/settings/PrivacySection";
import { EmailStatusCard } from "@/components/settings/EmailStatusCard";
import { TaxQuartersSection } from "@/components/settings/TaxQuartersSection";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

// ---------------------------------------------------------------------------
// Reminder config section
// ---------------------------------------------------------------------------

interface ReminderConfig {
  intervalDays: number[];
  maxReminders: number;
}

const DEFAULT_REMINDER_CONFIG: ReminderConfig = { intervalDays: [7, 14, 21], maxReminders: 3 };

function parseReminderConfig(json: string): ReminderConfig {
  if (!json) return DEFAULT_REMINDER_CONFIG;
  try {
    const parsed = JSON.parse(json) as Partial<ReminderConfig>;
    return {
      intervalDays: Array.isArray(parsed.intervalDays) ? parsed.intervalDays.filter((d): d is number => typeof d === "number" && d > 0) : DEFAULT_REMINDER_CONFIG.intervalDays,
      maxReminders: typeof parsed.maxReminders === "number" && parsed.maxReminders > 0 ? Math.min(parsed.maxReminders, 10) : DEFAULT_REMINDER_CONFIG.maxReminders,
    };
  } catch {
    return DEFAULT_REMINDER_CONFIG;
  }
}

function ReminderConfigSection({ reminderConfigJson, onChange }: { reminderConfigJson: string; onChange: (json: string) => void }) {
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

type Section = "profile" | "defaults" | "terms" | "bank" | "privacy" | "tax" | "reminders";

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
    includeCancellationNotice: boolean;
    defaultVariationClause: string;
    defaultDayRatePence: string | null;
    defaultCalloutRatePence: string | null;
    priceFluctuationThresholdBp: number;
    priceFixPeriodDays: number;
    defaultDepositPercentBp: number | null;
    requireDeposit: boolean;
    bankAccountName: string | null;
    bankSortCode: string | null;
    bankAccountNumber: string | null;
    bankName: string | null;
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
    accountingMethod: string;
    reminderConfigJson: string | null;
    mileageRateConfig: string | null;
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
          includeCancellationNotice: d.settings.includeCancellationNotice,
          defaultVariationClause: d.settings.defaultVariationClause,
          defaultDayRatePence: d.settings.defaultDayRatePence ?? null,
          defaultCalloutRatePence: d.settings.defaultCalloutRatePence ?? null,
          priceFluctuationThresholdBp: d.settings.priceFluctuationThresholdBp,
          priceFixPeriodDays: d.settings.priceFixPeriodDays,
          defaultDepositPercentBp: d.settings.defaultDepositPercentBp ?? null,
          requireDeposit: d.settings.requireDeposit,
          bankAccountName: d.settings.bankAccountName ?? "",
          bankSortCode: d.settings.bankSortCode ?? "",
          bankAccountNumber: d.settings.bankAccountNumber ?? "",
          bankName: d.settings.bankName ?? "",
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
          accountingMethod: d.settings.accountingMethod ?? "cash",
          reminderConfigJson: d.settings.reminderConfigJson ?? null,
          mileageRateConfig: d.settings.mileageRateConfig ?? null,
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
      includeCancellationNotice: Boolean(settings.includeCancellationNotice),
      defaultVariationClause: settings.defaultVariationClause,
      defaultDayRatePence: settings.defaultDayRatePence ? Number(settings.defaultDayRatePence) : null,
      defaultCalloutRatePence: settings.defaultCalloutRatePence ? Number(settings.defaultCalloutRatePence) : null,
      priceFluctuationThresholdBp: numOr(settings.priceFluctuationThresholdBp, 500),
      priceFixPeriodDays: numOr(settings.priceFixPeriodDays, 30),
      defaultDepositPercentBp: settings.defaultDepositPercentBp != null ? numOr(settings.defaultDepositPercentBp, 0) : null,
      requireDeposit: Boolean(settings.requireDeposit),
      bankAccountName: settings.bankAccountName || null,
      bankSortCode: settings.bankSortCode || null,
      bankAccountNumber: settings.bankAccountNumber || null,
      bankName: settings.bankName || null,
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
      accountingMethod: settings.accountingMethod || "cash",
      reminderConfigJson: settings.reminderConfigJson || null,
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
            ["reminders", "Payment reminders", Bell],
            ["tax", "Tax quarters", CalendarDays],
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
                <Field label="Day rate (variation work)" htmlFor="dr" optional hint="Standard day rate for variation work, shown on quotes.">
                  <MoneyInput
                    id="dr"
                    valuePence={settings.defaultDayRatePence ? Number(settings.defaultDayRatePence) : null}
                    onChange={(pence) => setS("defaultDayRatePence", pence === null ? "" : String(pence))}
                  />
                </Field>
                <Field label="Callout rate" htmlFor="cr" optional hint="Standard callout/attendance fee for variation work.">
                  <MoneyInput
                    id="cr"
                    valuePence={settings.defaultCalloutRatePence ? Number(settings.defaultCalloutRatePence) : null}
                    onChange={(pence) => setS("defaultCalloutRatePence", pence === null ? "" : String(pence))}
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
                <Field label="Standard terms and conditions" htmlFor="tc" hint="Printed at the foot of every quotation PDF. Markdown formatting is supported.">
                  <MarkdownEditor
                    id="tc"
                    rows={5}
                    value={String(settings.defaultTermsAndConditions ?? "")}
                    onChange={(v) => setS("defaultTermsAndConditions", v)}
                    placeholder="Standard terms and conditions apply."
                  />
                </Field>
                <Field label="Cancellation notice" htmlFor="cn" hint="Consumer Contracts Regulations 2013: shows the cancellation notice and Model Cancellation Form on quotation share pages and signed PDFs.">
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input id="cn" type="checkbox" checked={Boolean(settings.includeCancellationNotice)} onChange={(e) => setS("includeCancellationNotice", e.target.checked)} className="mt-1 size-4" />
                    <span>Include cancellation notice on residential quotations</span>
                  </label>
                </Field>
                <Field label="Variation clause" htmlFor="vc" hint="Printed on quotation PDFs. Covers scope changes and extra work.">
                  <Textarea id="vc" rows={4} value={String(settings.defaultVariationClause ?? "")} onChange={(e) => setS("defaultVariationClause", e.target.value)} />
                </Field>
                <div className="sm:col-span-2">
                  <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
                    <RefreshCw className="size-4 text-primary-600" aria-hidden /> Material price fluctuation
                  </h3>
                </div>
                <Field label="Price fix period (days)" htmlFor="pfp" hint="How long the quoted price is guaranteed.">
                  <Input id="pfp" inputMode="numeric" value={String(settings.priceFixPeriodDays ?? 30)} onChange={(e) => setS("priceFixPeriodDays", e.target.value)} />
                </Field>
                <Field label="Escalation threshold (%)" htmlFor="eth" hint="Supplier price increase percentage before passing to customer.">
                  <PercentInput id="eth" valueBp={settings.priceFluctuationThresholdBp === "" ? null : numOr(settings.priceFluctuationThresholdBp, 500)} onChange={(bp) => setS("priceFluctuationThresholdBp", bp === null ? "" : String(bp))} />
                </Field>
                <div className="sm:col-span-2">
                  <h3 className="flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800">
                    <Landmark className="size-4 text-primary-600" aria-hidden /> Deposit &amp; payment schedule
                  </h3>
                </div>
                <Field label="Default deposit (%)" htmlFor="ddp" hint="Percentage of quote total required upfront. Leave empty for no deposit.">
                  <PercentInput id="ddp" valueBp={settings.defaultDepositPercentBp === "" || settings.defaultDepositPercentBp == null ? null : numOr(settings.defaultDepositPercentBp, 0)} onChange={(bp) => setS("defaultDepositPercentBp", bp === null ? "" : String(bp))} />
                </Field>
                <Field label="Require deposit" htmlFor="rd" hint="Enforce deposit on all new quotations.">
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input id="rd" type="checkbox" checked={Boolean(settings.requireDeposit)} onChange={(e) => setS("requireDeposit", e.target.checked)} className="mt-1 size-4" />
                    <span>Require deposit before work begins</span>
                  </label>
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
              <div className="space-y-4">
                <Field label="Account name" htmlFor="bankAccountName" hint="Name on the bank account">
                  <Input id="bankAccountName" value={String(settings.bankAccountName ?? "")} onChange={(e) => setS("bankAccountName", e.target.value)} />
                </Field>
                <Field label="Sort code" htmlFor="bankSortCode" hint="e.g. 12-34-56">
                  <Input id="bankSortCode" value={String(settings.bankSortCode ?? "")} onChange={(e) => setS("bankSortCode", e.target.value)} />
                </Field>
                <Field label="Account number" htmlFor="bankAccountNumber" hint="e.g. 12345678">
                  <Input id="bankAccountNumber" value={String(settings.bankAccountNumber ?? "")} onChange={(e) => setS("bankAccountNumber", e.target.value)} />
                </Field>
                <Field label="Bank name" htmlFor="bankName" hint="e.g. Barclays Business Banking">
                  <Input id="bankName" value={String(settings.bankName ?? "")} onChange={(e) => setS("bankName", e.target.value)} />
                </Field>
                <p className="text-xs text-gray-500">These details are shown on your quotation and invoice PDFs so clients know how to pay by BACS.</p>
              </div>
            ) : null}

            {section === "privacy" ? <PrivacySection aiPrivacyMode={Boolean(settings.aiPrivacyMode)} onChangeAiPrivacyMode={(v) => setS("aiPrivacyMode", v)} /> : null}

            {section === "reminders" ? <ReminderConfigSection reminderConfigJson={String(settings.reminderConfigJson ?? "")} onChange={(v) => setS("reminderConfigJson", v)} /> : null}

            {section === "tax" ? (
              <TaxQuartersSection
                accountingMethod={String(settings.accountingMethod ?? "cash")}
                onChangeAccountingMethod={(v) => setS("accountingMethod", v)}
              />
            ) : null}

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
