"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, SlidersHorizontal, FileText, Landmark, Check, ShieldCheck, ShieldEllipsis, Sparkles, CalendarDays, Bell, Users, Clock, CreditCard, Monitor, Plug } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { PrivacySection } from "@/components/settings/PrivacySection";
import { TaxQuartersSection } from "@/components/settings/TaxQuartersSection";
import { ReminderConfigSection } from "@/components/settings/ReminderConfigSection";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { DefaultsSection } from "@/components/settings/DefaultsSection";
import { TermsSection } from "@/components/settings/TermsSection";
import { BankSection } from "@/components/settings/BankSection";
import { StripeSection } from "@/components/settings/StripeSection";
import { IntegrationsSection } from "@/components/settings/IntegrationsSection";
import { NotificationPreferencesSection } from "@/components/settings/NotificationPreferencesSection";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

type Section = "profile" | "defaults" | "terms" | "bank" | "payments" | "privacy" | "tax" | "reminders" | "integrations" | "notifications";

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
    stripeAccountId: string | null;
    stripeEnabled: boolean;
    bankPaymentReference: string | null;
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
          stripeAccountId: d.settings.stripeAccountId ?? null,
          stripeEnabled: d.settings.stripeEnabled,
          bankPaymentReference: d.settings.bankPaymentReference ?? null,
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
        <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Settings</h1>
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
      stripeAccountId: settings.stripeAccountId || null,
      stripeEnabled: Boolean(settings.stripeEnabled),
      bankPaymentReference: settings.bankPaymentReference || null,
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
      <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100">Settings</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-500">
        These appear on your quotations and emails. Changes apply to new quotations.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex flex-wrap gap-2 lg:flex-col" aria-label="Settings sections">
          {([
            ["profile", "Business profile", Building2],
            ["defaults", "Quotation & invoice defaults", SlidersHorizontal],
            ["terms", "Terms & email", FileText],
            ["bank", "Bank details", Landmark],
            ["payments", "Online payments", CreditCard],
            ["reminders", "Payment reminders", Bell],
            ["notifications", "Notification settings", Bell],
            ["tax", "Tax quarters", CalendarDays],
            ["privacy", "Data & privacy", ShieldEllipsis],
            ["integrations", "Integrations", Plug],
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
                  : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
          <Link
            href="/settings/security"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <ShieldCheck className="size-4" aria-hidden />
            Account security
          </Link>
          <Link
            href="/settings/sessions"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <Monitor className="size-4" aria-hidden />
            Sessions
          </Link>
          <Link
            href="/settings/team"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <Users className="size-4" aria-hidden />
            Team
          </Link>
          <Link
            href="/settings/audit"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <Clock className="size-4" aria-hidden />
            Activity log
          </Link>
          <Link
            href="/onboarding"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          >
            <Sparkles className="size-4" aria-hidden />
            First-run setup
          </Link>
        </nav>

        <Card className="p-5 sm:p-6">
          {section === "integrations" ? (
            <IntegrationsSection />
          ) : (
          <form onSubmit={submit} noValidate>
            {section === "profile" ? <ProfileSection profile={profile} setP={setP} /> : null}

            {section === "defaults" ? <DefaultsSection settings={settings} setS={setS} /> : null}

            {section === "terms" ? <TermsSection settings={settings} setS={setS} businessEmail={data?.business?.email ?? ""} /> : null}

            {section === "bank" ? <BankSection settings={settings} setS={setS} /> : null}

            {section === "payments" ? <StripeSection settings={settings} setS={setS} /> : null}

            {section === "privacy" ? <PrivacySection aiPrivacyMode={Boolean(settings.aiPrivacyMode)} onChangeAiPrivacyMode={(v) => setS("aiPrivacyMode", v)} /> : null}

            {section === "reminders" ? <ReminderConfigSection reminderConfigJson={String(settings.reminderConfigJson ?? "")} onChange={(v) => setS("reminderConfigJson", v)} /> : null}

            {section === "notifications" ? <NotificationPreferencesSection /> : null}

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
          )}
        </Card>
      </div>
    </div>
  );
}
