"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Banknote, AlertCircle } from "lucide-react";
import { Card } from "@/components/ui/display";
import { MoneyInput } from "@/components/ui/inputs";
import type { TaxAdjustments } from "./types";

function AdjustmentField({
  label,
  value,
  onChange,
  hint,
  isToggle,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: string;
  isToggle?: boolean;
}) {
  if (isToggle) {
    return (
      <label className="flex items-center gap-3 rounded-lg border border-slate-200 dark:border-zinc-700 p-3">
        <input
          type="checkbox"
          checked={value > 0}
          onChange={(e) => onChange(e.target.checked ? 126_00 : 0)}
          className="size-4 rounded border-slate-300 dark:border-zinc-700 text-primary-600 focus:ring-primary-500"
        />
        <div>
          <span className="text-sm font-medium text-slate-700 dark:text-zinc-300">{label}</span>
          {hint && <p className="text-xs text-slate-500 dark:text-zinc-500">{hint}</p>}
        </div>
      </label>
    );
  }
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-zinc-300">{label}</label>
      {hint && <p className="mb-1 text-xs text-slate-500 dark:text-zinc-500">{hint}</p>}
      <MoneyInput valuePence={value} onChange={(v) => onChange(v ?? 0)} />
    </div>
  );
}

export function TaxAdjustmentsPanel({
  adjustments,
  onUpdate,
}: {
  adjustments: TaxAdjustments;
  onUpdate: (patch: Partial<TaxAdjustments>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasAny = Object.values(adjustments).some((v) => {
    if (typeof v === "boolean") return v;
    if (typeof v === "string") return v !== "NONE";
    return v > 0;
  });

  const STUDENT_LOAN_PLANS = [
    { value: "NONE", label: "No student loan" },
    { value: "PLAN_1", label: "Plan 1 (pre-2012)" },
    { value: "PLAN_2", label: "Plan 2 (post-2012)" },
    { value: "PLAN_4", label: "Plan 4 (Scottish)" },
    { value: "POSTGRAD", label: "Postgraduate loan" },
  ];

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between border-b border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900/50 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2">
          <Banknote className="size-4 text-slate-500 dark:text-zinc-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Tax Adjustments</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-500">
              {hasAny ? "Adjustments applied" : "Other income, pension, allowances, payments, etc."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasAny && (
            <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700">
              Active
            </span>
          )}
          {expanded ? <ChevronUp className="size-5 text-slate-400 dark:text-zinc-500" /> : <ChevronDown className="size-5 text-slate-400 dark:text-zinc-500" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-4 p-4">
          <p className="text-xs text-slate-500 dark:text-zinc-500">
            Enter additional information to get a more accurate tax estimate. All fields are optional — skip anything that doesn&apos;t apply to you.
          </p>

          {/* Other Income */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Other Income</h3>
            <p className="mb-2 text-[10px] text-slate-400">Income outside your self-employment. Only fill in what applies to you.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="Employment income (PAYE)" value={adjustments.employmentIncome} onChange={(v) => onUpdate({ employmentIncome: v })} hint="Total gross pay from P60 — box 1 of SA102" />
              <AdjustmentField label="Savings interest" value={adjustments.savingsIncome} onChange={(v) => onUpdate({ savingsIncome: v })} hint="Total gross interest from all banks/building societies" />
              <AdjustmentField label="Dividend income" value={adjustments.dividendsIncome} onChange={(v) => onUpdate({ dividendsIncome: v })} hint="Total gross dividends before tax credit (SA105 Section D)" />
              <AdjustmentField label="Property/rental income" value={adjustments.propertyIncome} onChange={(v) => onUpdate({ propertyIncome: v })} hint="Net rental income from SA105 Section F (or this section)" />
              <AdjustmentField label="State Pension" value={adjustments.statePension} onChange={(v) => onUpdate({ statePension: v })} hint="State Pension received during the tax year — found on P60 or pension statement" />
            </div>
          </div>

          {/* Tax Reliefs */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Tax Reliefs &amp; Allowances</h3>
            <p className="mb-2 text-[10px] text-slate-400">Amounts that reduce your taxable income or tax bill.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="Personal pension contributions" value={adjustments.pensionContributions} onChange={(v) => onUpdate({ pensionContributions: v })} hint="Net contributions — tax relief is added automatically (e.g. £80 → £100 gross)" />
              <AdjustmentField label="Marriage Allowance" value={adjustments.marriageAllowance} onChange={(v) => onUpdate({ marriageAllowance: v })} hint="Your spouse transfers £1,260 of their PA to you. Saves up to £252 if basic-rate taxpayer." isToggle />
              <AdjustmentField label="Gift Aid donations" value={adjustments.giftAid} onChange={(v) => onUpdate({ giftAid: v })} hint="Gross amount — extends basic rate band by 25% of the donation" />
              <div className="rounded-lg border border-slate-200 dark:border-zinc-700 p-3">
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={adjustments.blindPersonAllowance}
                    onChange={(e) => onUpdate({ blindPersonAllowance: e.target.checked })}
                    className="size-4 rounded border-slate-300 dark:border-zinc-700 text-primary-600 focus:ring-primary-500"
                  />
                  <div>
                    <span className="text-sm font-medium text-slate-700 dark:text-zinc-300">Blind Person&apos;s Allowance</span>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">Adds £2,520 to your Personal Allowance. Tick if registered blind or severely sight-impaired.</p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Student Loan */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Student Loan</h3>
            <p className="mb-2 text-[10px] text-slate-400">Repayments via Self Assessment (not deducted by employer via PAYE).</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700 dark:text-zinc-300">Student loan plan</label>
                <select
                  value={adjustments.studentLoanPlan}
                  onChange={(e) => onUpdate({ studentLoanPlan: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 text-sm text-slate-900 dark:text-zinc-100 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                >
                  {STUDENT_LOAN_PLANS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                {adjustments.studentLoanPlan !== "NONE" && (
                  <p className="mt-1 text-[10px] text-slate-400">
                    Repayment auto-calculated from your total income. Only applies to self-assessment — employer deductions are separate.
                  </p>
                )}
              </div>
              {adjustments.studentLoanPlan !== "NONE" && (
                <AdjustmentField label="Manual override (optional)" value={adjustments.studentLoan} onChange={(v) => onUpdate({ studentLoan: v })} hint="Leave at 0 for auto-calculation. Enter a value to override." />
              )}
            </div>
          </div>

          {/* Child Benefit (HICBC) */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Child Benefit (HICBC)</h3>
            <p className="mb-2 text-[10px] text-slate-400">If your income is over £60k, HMRC claws back some or all child benefit via your tax return.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="Annual child benefit received" value={adjustments.childBenefitAmount} onChange={(v) => onUpdate({ childBenefitAmount: v })} hint="Total child benefit for the tax year. Only needed if income exceeds £60k." />
            </div>
          </div>

          {/* Tax Already Paid */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-500">Tax Already Paid</h3>
            <p className="mb-2 text-[10px] text-slate-400">Credits for tax you&apos;ve already paid — this reduces what you owe.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <AdjustmentField label="PAYE tax deducted" value={adjustments.taxAlreadyPaid} onChange={(v) => onUpdate({ taxAlreadyPaid: v })} hint="Total income tax deducted via PAYE (box 8 of P60)" />
              <AdjustmentField label="Payments on account" value={adjustments.paymentsOnAccount} onChange={(v) => onUpdate({ paymentsOnAccount: v })} hint="Amounts already paid towards this year's tax (check your HMRC statement)" />
            </div>
          </div>

          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="size-4 shrink-0 text-amber-600 mt-0.5" />
              <div className="text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <p className="font-semibold">Important: This is an estimate, not your final tax bill.</p>
                <p>The calculation uses standard HMRC rates for the selected tax year. Your actual liability may differ due to:</p>
                <ul className="list-disc pl-4">
                  <li>Capital gains (use the Capital Gains section above)</li>
                  <li>Benefits in kind (company car, private medical)</li>
                  <li>Overseas income or gains</li>
                </ul>
                <p className="mt-1">Always verify with your accountant before filing. The tool helps you understand your liability — it doesn&apos;t replace professional advice.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
