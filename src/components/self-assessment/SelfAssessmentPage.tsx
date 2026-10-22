"use client";

import { useCallback, useEffect, useState } from "react";
import { Calculator, Download, Package, Info } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { PersonalDetailsSection } from "./PersonalDetailsSection";
import { EmploymentSection } from "./EmploymentSection";
import { PropertySection } from "./PropertySection";
import { SavingsSection } from "./SavingsSection";
import { DividendsSection } from "./DividendsSection";
import { CapitalGainsSection } from "./CapitalGainsSection";
import { PensionsGiftAidSection } from "./PensionsGiftAidSection";
import { CapitalAllowancesSection } from "./CapitalAllowancesSection";
import type { SelfAssessmentResult, TaxAdjustments } from "./types";
import { DEFAULT_ADJUSTMENTS } from "./types";
import { currentTaxYear, taxYearOptions } from "./utils";
import { IntroCard } from "./IntroCard";
import { TaxAdjustmentsPanel } from "./TaxAdjustmentsPanel";
import { SelfAssessmentContent } from "./SelfAssessmentContent";
import { XeroPeriodPush } from "@/components/integrations/XeroPeriodPush";
import { QboPeriodPush } from "@/components/integrations/QboPeriodPush";

export function SelfAssessmentPage() {
  const [taxYear, setTaxYear] = useState(currentTaxYear);
  const [accountingMethod, setAccountingMethod] = useState<"cash" | "accruals">("cash");
  const [adjustments, setAdjustments] = useState<TaxAdjustments>(DEFAULT_ADJUSTMENTS);
  const [result, setResult] = useState<SelfAssessmentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadAdjustments() {
      try {
        const res = await clientApi<{ employmentIncome: number; savingsIncome: number; dividendsIncome: number; propertyIncome: number; statePension: number; pensionContributions: number; marriageAllowance: number; blindPersonAllowance: boolean; studentLoan: number; studentLoanPlan: string; giftAid: number; childBenefitAmount: number; taxAlreadyPaid: number; paymentsOnAccount: number }>(`/api/self-assessment/${taxYear}/adjustments`);
        if (cancelled) return;
        setAdjustments({
          employmentIncome: res.employmentIncome ?? 0,
          savingsIncome: res.savingsIncome ?? 0,
          dividendsIncome: res.dividendsIncome ?? 0,
          propertyIncome: res.propertyIncome ?? 0,
          statePension: res.statePension ?? 0,
          pensionContributions: res.pensionContributions ?? 0,
          marriageAllowance: res.marriageAllowance ?? 0,
          blindPersonAllowance: res.blindPersonAllowance ?? false,
          studentLoan: res.studentLoan ?? 0,
          studentLoanPlan: res.studentLoanPlan ?? "NONE",
          giftAid: res.giftAid ?? 0,
          childBenefitAmount: res.childBenefitAmount ?? 0,
          taxAlreadyPaid: res.taxAlreadyPaid ?? 0,
          paymentsOnAccount: res.paymentsOnAccount ?? 0,
        });
      } catch {
        // Ignore errors on load - adjustments default to zero
      }
    }
    void loadAdjustments();
    return () => { cancelled = true; };
  }, [taxYear]);

  const buildUrl = useCallback(() => {
    const params = new URLSearchParams({ method: accountingMethod });
    for (const [k, v] of Object.entries(adjustments)) {
      if (k === "blindPersonAllowance") {
        if (v) params.set("blindPersonAllowance", "true");
      } else if (k === "studentLoanPlan") {
        params.set("studentLoanPlan", String(v));
      } else if (typeof v === "number" && v > 0) {
        params.set(k, String(v));
      }
    }
    return `/api/self-assessment/${taxYear}?${params.toString()}`;
  }, [taxYear, accountingMethod, adjustments]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await clientApi<SelfAssessmentResult>(buildUrl());
        if (cancelled) return;
        setResult(res);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load self-assessment"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        await clientApi(`/api/self-assessment/${taxYear}/adjustments`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(adjustments),
        });
      } catch {
        // Silently fail - adjustments are still in local state
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [adjustments, taxYear]);

  function handleExport() {
    const params = new URLSearchParams({ method: accountingMethod });
    for (const [k, v] of Object.entries(adjustments)) {
      if (k === "blindPersonAllowance") {
        if (v) params.set("blindPersonAllowance", "true");
      } else if (k === "studentLoanPlan") {
        params.set("studentLoanPlan", String(v));
      } else if (typeof v === "number" && v > 0) {
        params.set(k, String(v));
      }
    }
    window.open(`/api/self-assessment/${taxYear}/export?${params.toString()}`, "_blank", "noopener,noreferrer");
  }

  function handleTaxPackDownload() {
    window.open(`/api/self-assessment/${taxYear}/tax-pack?method=${accountingMethod}`, "_blank", "noopener,noreferrer");
  }

  function updateAdjustment(patch: Partial<TaxAdjustments>) {
    setAdjustments((prev) => ({ ...prev, ...patch }));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Self Assessment"
        description="Your tax return at a glance — SA100 with SA103 self-employment details"
        icon={<Calculator className="size-6" />}
        actions={
          result ? (
            <div className="flex flex-wrap gap-2">
              <XeroPeriodPush scope="YEAR" taxYear={taxYear} compact />
              <QboPeriodPush scope="YEAR" taxYear={taxYear} compact />
              <Button variant="secondary" size="md" icon={<Download className="size-4" aria-hidden />} onClick={handleExport}>
                Export CSV
              </Button>
              <Button variant="primary" size="md" icon={<Package className="size-4" aria-hidden />} onClick={handleTaxPackDownload}>
                Download Tax Pack
              </Button>
            </div>
          ) : undefined
        }
      />

      <IntroCard />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-text-muted">Tax Year</span>
            <select
              value={taxYear}
              onChange={(e) => setTaxYear(Number(e.target.value))}
              className="h-11 rounded-lg border border-slate-500 dark:border-zinc-500 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              {taxYearOptions().map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-text-muted">Accounting</span>
              <span title="Cash basis: record income when received, expenses when paid. Most sole traders use this. Accruals basis: record income when invoiced and expenses when incurred, regardless of when cash moves.">
                <Info className="size-3.5 text-slate-500 dark:text-zinc-400" />
              </span>
            </div>
            <select
              value={accountingMethod}
              onChange={(e) => setAccountingMethod(e.target.value as "cash" | "accruals")}
              className="h-11 rounded-lg border border-slate-500 dark:border-zinc-500 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="cash">Cash basis</option>
              <option value="accruals">Accruals basis</option>
            </select>
          </label>
          <p className="text-[10px] text-slate-500 dark:text-zinc-400 max-w-xs">
            {accountingMethod === "cash"
              ? "Cash basis: income counted when received, expenses when paid. Simpler — most sole traders use this."
              : "Accruals: income counted when invoiced, expenses when incurred. More complex — may be needed if turnover exceeds £150k."}
          </p>
        </div>
      </Card>

      <TaxAdjustmentsPanel adjustments={adjustments} onUpdate={updateAdjustment} />

      <div className="space-y-4">
        <PersonalDetailsSection taxYear={taxYear} />
        <EmploymentSection taxYear={taxYear} />
        <PropertySection taxYear={taxYear} />
        <SavingsSection taxYear={taxYear} />
        <DividendsSection taxYear={taxYear} />
        <CapitalGainsSection taxYear={taxYear} />
        <PensionsGiftAidSection taxYear={taxYear} />
        <CapitalAllowancesSection taxYear={taxYear} />
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      )}

      {!loading && !error && !result && (
        <EmptyState
          icon={<Calculator className="size-6" />}
          title="No data available"
          description="Select a tax year to view your Self Assessment summary."
        />
      )}

      {!loading && result && <SelfAssessmentContent result={result} />}
    </div>
  );
}
