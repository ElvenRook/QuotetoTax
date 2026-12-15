"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, SlidersHorizontal, FileText, Landmark, Check, ShieldCheck, ShieldEllipsis, Sparkles, CalendarDays, Bell, Users, Clock, CreditCard, Monitor, Plug, ChevronDown, ImagePlus, ClipboardList, KeyRound, Mail } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";
import { APP_VERSION } from "@/lib/version";
import { Button } from "@/components/ui/Button";
import { PrivacySection } from "@/components/settings/PrivacySection";
import { TaxQuartersSection } from "@/components/settings/TaxQuartersSection";
import { ReminderConfigSection } from "@/components/settings/ReminderConfigSection";
import { ChecklistTemplatesSection } from "@/components/settings/ChecklistTemplatesSection";
import { ProfileSection } from "@/components/settings/ProfileSection";
import { DefaultsSection } from "@/components/settings/DefaultsSection";
import { TermsSection } from "@/components/settings/TermsSection";
import { BankSection } from "@/components/settings/BankSection";
import { StripeSection } from "@/components/settings/StripeSection";
import { IntegrationsSection } from "@/components/settings/IntegrationsSection";
import { ApiKeysSection } from "@/components/settings/ApiKeysSection";
import { NotificationPreferencesSection } from "@/components/settings/NotificationPreferencesSection";
import { BrandingSection } from "@/components/settings/BrandingSection";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

type Section = "profile" | "defaults" | "terms" | "bank" | "payments" | "privacy" | "tax" | "reminders" | "checklists" | "integrations" | "notifications" | "branding" | "apikeys";

const SECTION_OPTIONS: Array<{ key: Section; label: string; icon: typeof Building2 }> = [
  { key: "profile", label: "Business profile", icon: Building2 },
  { key: "defaults", label: "Quotation & invoice defaults", icon: SlidersHorizontal },
  { key: "terms", label: "Terms & email", icon: FileText },
  { key: "bank", label: "Bank details", icon: Landmark },
  { key: "payments", label: "Online payments", icon: CreditCard },
  { key: "reminders", label: "Payment reminders", icon: Bell },
  { key: "checklists", label: "Job checklists", icon: ClipboardList },
  { key: "notifications", label: "Notification settings", icon: Bell },
  { key: "tax", label: "Tax quarters", icon: CalendarDays },
  { key: "privacy", label: "Data & privacy", icon: ShieldEllipsis },
  { key: "branding", label: "Branding", icon: Sparkles },
  { key: "integrations", label: "Integrations", icon: Plug },
  { key: "apikeys", label: "API keys", icon: KeyRound },
];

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
    bankAutoMatchEnabled: boolean;
    recurringInvoiceRemindDays: number;
    accountingMethod: string;
    reminderConfigJson: string | null;
    checklistTemplatesJson: string | null;
    mileageRateConfig: string | null;
    stripeAccountId: string | null;
    stripeEnabled: boolean;
    bankPaymentReference: string | null;
    paymentLinkUrl: string | null;
    brandColor: string | null;
  };
}

export function Settings({ canManageAppBranding = false }: { canManageAppBranding?: boolean }) {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<Section>(() => {
    if (typeof window !== "undefined") {
      const saved = sessionStorage.getItem("settings:section");
      if (saved && SECTION_OPTIONS.some((s) => s.key === saved)) return saved as Section;
    }
    return "profile";
  });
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
          bankAutoMatchEnabled: d.settings.bankAutoMatchEnabled,
          recurringInvoiceRemindDays: d.settings.recurringInvoiceRemindDays,
          accountingMethod: d.settings.accountingMethod ?? "cash",
          reminderConfigJson: d.settings.reminderConfigJson ?? null,
          checklistTemplatesJson: d.settings.checklistTemplatesJson ?? null,
          mileageRateConfig: d.settings.mileageRateConfig ?? null,
          stripeAccountId: d.settings.stripeAccountId ?? null,
          stripeEnabled: d.settings.stripeEnabled,
          bankPaymentReference: d.settings.bankPaymentReference ?? null,
          paymentLinkUrl: d.settings.paymentLinkUrl ?? null,
          brandColor: d.settings.brandColor ?? null,
        });
      })
      .catch((e) => {
        setError(errorMessage(e, "Failed to load settings"));
      });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    sessionStorage.setItem("settings:section", section);
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [section]);

  useRealtimeSync(useCallback(() => { void load(); }, [load]), ["business"]);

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

  function changeSection(s: Section) {
    setSection(s);
  }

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
      bankAutoMatchEnabled: Boolean(settings.bankAutoMatchEnabled),
      recurringInvoiceRemindDays: numOr(settings.recurringInvoiceRemindDays, 3),
      accountingMethod: settings.accountingMethod || "cash",
      reminderConfigJson: settings.reminderConfigJson || null,
      checklistTemplatesJson: settings.checklistTemplatesJson || null,
      stripeAccountId: settings.stripeAccountId || null,
      stripeEnabled: Boolean(settings.stripeEnabled),
      bankPaymentReference: settings.bankPaymentReference || null,
      paymentLinkUrl: settings.paymentLinkUrl || null,
      brandColor: settings.brandColor || null,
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
      <p className="mt-1 text-sm text-text-muted">
        These appear on your quotations and emails. Changes apply to new quotations.
      </p>

      <div className="mt-4 grid gap-4 lg:mt-6 lg:grid-cols-[220px_1fr] lg:gap-6">
        {/* Mobile: dropdown select + sub-page links */}
        <div className="lg:hidden">
          <label htmlFor="settings-section" className="sr-only">Settings section</label>
          <div className="relative">
            <select
              id="settings-section"
              value={section}
              onChange={(e) => changeSection(e.target.value as Section)}
              className="w-full appearance-none rounded-lg border border-slate-500 bg-white px-3 py-3 pr-10 text-sm font-medium text-slate-900 shadow-sm dark:border-zinc-500 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {SECTION_OPTIONS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
          </div>

          <div className="mt-4 space-y-1 border-t border-slate-100 pt-4 dark:border-zinc-800">
            <p className="px-1 text-xs font-medium uppercase tracking-wider text-text-muted">Account & access</p>
            {([
              ["/settings/email", "Email", Mail],
              ["/settings/security", "Account security", ShieldCheck],
              ["/settings/sessions", "Sessions", Monitor],
              ["/settings/team", "Team", Users],
              ["/settings/audit", "Activity log", Clock],
            ] as Array<[string, string, typeof Building2]>).map(([href, label, Icon]) => (
              <Link
                key={href}
                href={href}
                className="flex h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
            <Link
              href="/onboarding"
              className="flex h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <Sparkles className="size-4" aria-hidden />
              First-run setup
            </Link>
            {canManageAppBranding ? (
              <Link
                href="/settings/app-branding"
                className="flex h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <ImagePlus className="size-4" aria-hidden />
                App branding
              </Link>
            ) : null}
          </div>
        </div>

        {/* Desktop: sidebar nav */}
        <nav className="hidden flex-col gap-1 lg:flex" aria-label="Settings sections">
          {SECTION_OPTIONS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => changeSection(key)}
              aria-current={section === key ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                section === key
                  ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                  : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-zinc-800">
            <p className="px-3 pb-1 text-xs font-medium uppercase tracking-wider text-text-muted">Account & access</p>
            {([
              ["/settings/email", "Email", Mail],
              ["/settings/security", "Account security", ShieldCheck],
              ["/settings/sessions", "Sessions", Monitor],
              ["/settings/team", "Team", Users],
              ["/settings/audit", "Activity log", Clock],
            ] as Array<[string, string, typeof Building2]>).map(([href, label, Icon]) => (
              <Link
                key={href}
                href={href}
                className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </Link>
            ))}
            <Link
              href="/onboarding"
              className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Sparkles className="size-4" aria-hidden />
              First-run setup
            </Link>
            {canManageAppBranding ? (
              <Link
                href="/settings/app-branding"
                className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-zinc-400 transition-colors hover:bg-slate-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <ImagePlus className="size-4" aria-hidden />
                App branding
              </Link>
            ) : null}
          </div>
        </nav>

        <div ref={cardRef}>
        <Card className="p-4 sm:p-5 lg:p-6">
          {section === "integrations" ? (
            <IntegrationsSection />
          ) : section === "apikeys" ? (
            <ApiKeysSection />
          ) : (
          <form onSubmit={submit} noValidate>
            {section === "profile" ? <ProfileSection profile={profile} setP={setP} /> : null}

            {section === "defaults" ? <DefaultsSection settings={settings} setS={setS} /> : null}

            {section === "terms" ? <TermsSection settings={settings} setS={setS} businessEmail={data?.business?.email ?? ""} /> : null}

            {section === "bank" ? <BankSection settings={settings} setS={setS} /> : null}

            {section === "payments" ? <StripeSection settings={settings} setS={setS} /> : null}

            {section === "privacy" ? <PrivacySection aiPrivacyMode={Boolean(settings.aiPrivacyMode)} onChangeAiPrivacyMode={(v) => setS("aiPrivacyMode", v)} /> : null}

            {section === "reminders" ? <ReminderConfigSection reminderConfigJson={String(settings.reminderConfigJson ?? "")} onChange={(v) => setS("reminderConfigJson", v)} /> : null}

            {section === "checklists" ? (
              <ChecklistTemplatesSection
                checklistTemplatesJson={String(settings.checklistTemplatesJson ?? "")}
                onChange={(v) => setS("checklistTemplatesJson", v)}
              />
            ) : null}

            {section === "notifications" ? <NotificationPreferencesSection /> : null}

            {section === "tax" ? (
              <TaxQuartersSection
                accountingMethod={String(settings.accountingMethod ?? "cash")}
                onChangeAccountingMethod={(v) => setS("accountingMethod", v)}
              />
            ) : null}

            {section === "branding" ? <BrandingSection settings={settings} setS={setS} /> : null}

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

      {/* About footer — app version + copyright */}
      <footer className="mt-6 border-t border-slate-200 pt-4 text-center text-xs text-text-muted dark:border-zinc-800">
        <p>
          QuotetoTax v{APP_VERSION} · {COPYRIGHT_NOTICE}
        </p>
      </footer>
    </div>
  );
}
