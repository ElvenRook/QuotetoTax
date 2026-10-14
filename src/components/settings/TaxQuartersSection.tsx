"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Info, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/display";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  SA103S_BOXES,
  SA103F_BOXES,
  type HmrcBox,
} from "@/lib/calc/types";

interface TaxQuarterData {
  id: string;
  taxYear: number;
  quarter: number;
  startDate: string;
  endDate: string;
  deadline: string;
  status: string;
  _count: { expenses: number };
}

interface HmrcCategory {
  id: string;
  name: string;
  code: string;
  isDisallowable: boolean;
}

interface CategoryMapping {
  id: string;
  lineItemCategoryId: string;
  hmrcCategoryId: string;
  hmrcCategory: HmrcCategory;
}

const QUARTER_LABELS = ["Q1", "Q2", "Q3", "Q4"];
const STATUS_COLORS: Record<string, string> = {
  OPEN: "bg-slate-100 text-slate-700",
  CURRENT: "bg-blue-100 text-blue-700",
  CLOSED: "bg-green-100 text-green-700",
  SUBMITTED: "bg-purple-100 text-purple-700",
};

function penceToGBP(pence: number): string {
  return `£${(pence / 100).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export function TaxQuartersSection({
  accountingMethod,
  onChangeAccountingMethod,
}: {
  accountingMethod: string;
  onChangeAccountingMethod: (value: string) => void;
}) {
  const [quarters, setQuarters] = useState<TaxQuarterData[]>([]);
  const [hmrcCategories, setHmrcCategories] = useState<HmrcCategory[]>([]);
  const [mappings, setMappings] = useState<CategoryMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taxYearInput, setTaxYearInput] = useState(() => {
    const now = new Date();
    const month = now.getMonth();
    const day = now.getDate();
    const calendarYear = now.getFullYear();
    const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
    return String(isBeforeApril6 ? calendarYear : calendarYear + 1);
  });
  const [ensuring, setEnsuring] = useState(false);
  const [mappingsExpanded, setMappingsExpanded] = useState(false);
  const [newMappingCategory, setNewMappingCategory] = useState("");
  const [newMappingHmrc, setNewMappingHmrc] = useState("");
  const [savingMapping, setSavingMapping] = useState(false);

  // Form detection state
  const [turnoverPence, setTurnoverPence] = useState(0);
  const [detectedForm, setDetectedForm] = useState<"SA103S" | "SA103F">("SA103S");
  const [taxFormPreference, setTaxFormPreference] = useState<string | null>(null);
  const [savingFormPreference, setSavingFormPreference] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [quartersRes, hmrcRes, mappingsRes] = await Promise.all([
          clientApi<{
            quarters: TaxQuarterData[];
            currentYear: number;
            currentQuarter: number;
            turnoverPence: number;
            detectedForm: "SA103S" | "SA103F";
            taxFormPreference: string | null;
          }>("/api/tax-quarters"),
          clientApi<HmrcCategory[]>("/api/hmrc-categories"),
          clientApi<CategoryMapping[]>("/api/category-mappings"),
        ]);
        if (cancelled) return;
        setQuarters(quartersRes.quarters);
        setTaxYearInput(String(quartersRes.currentYear));
        setHmrcCategories(hmrcRes);
        setMappings(mappingsRes);
        setTurnoverPence(quartersRes.turnoverPence);
        setDetectedForm(quartersRes.detectedForm);
        setTaxFormPreference(quartersRes.taxFormPreference);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load tax quarter data"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const effectiveForm: "SA103S" | "SA103F" = (taxFormPreference as "SA103S" | "SA103F") ?? detectedForm;
  const activeBoxes: HmrcBox[] = effectiveForm === "SA103S" ? SA103S_BOXES : SA103F_BOXES;

  // Build a lookup from HMRC code -> category object
  const hmrcByCode = useMemo(() => {
    const map = new Map<string, HmrcCategory>();
    for (const c of hmrcCategories) map.set(c.code, c);
    return map;
  }, [hmrcCategories]);

  // Group existing mappings by their SA103S/SA103F box
  const mappingsByBox = useMemo(() => {
    const result: Array<{ box: HmrcBox; items: CategoryMapping[] }> = [];
    const used = new Set<string>();

    for (const box of activeBoxes) {
      const items = mappings.filter((m) => {
        const cat = hmrcByCode.get(m.hmrcCategory.code);
        if (!cat) return false;
        if (box.codes.includes(m.hmrcCategory.code)) {
          used.add(m.lineItemCategoryId);
          return true;
        }
        return false;
      });
      if (items.length > 0) result.push({ box, items });
    }

    // Mappings that don't belong to the active form
    const orphaned = mappings.filter((m) => !used.has(m.lineItemCategoryId));
    if (orphaned.length > 0) {
      result.push({
        box: { box: "—", label: "Not on " + effectiveForm, codes: [] },
        items: orphaned,
      });
    }

    return result;
  }, [mappings, activeBoxes, hmrcByCode, effectiveForm]);

  // HMRC categories available for the active form (for the dropdown)
  const availableHmrcForForm = useMemo(() => {
    const codes = new Set(activeBoxes.flatMap((b) => b.codes));
    return hmrcCategories.filter((c) => codes.has(c.code));
  }, [hmrcCategories, activeBoxes]);

  async function ensureQuarters() {
    setEnsuring(true);
    setError(null);
    try {
      const year = Number(taxYearInput);
      if (!Number.isFinite(year) || year < 2000 || year > 2100) {
        setError("Enter a valid tax year (e.g. 2026)");
        return;
      }
      const res = await clientApi<TaxQuarterData[]>("/api/tax-quarters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taxYear: year }),
      });
      setQuarters((prev) => {
        const merged = [...prev.filter((q) => q.taxYear !== year), ...res];
        return merged.sort((a, b) => b.taxYear - a.taxYear || a.quarter - b.quarter);
      });
    } catch (e) {
      setError(errorMessage(e, "Failed to create quarters"));
    } finally {
      setEnsuring(false);
    }
  }

  async function updateStatus(quarterId: string, status: string) {
    try {
      const updated = await clientApi<TaxQuarterData>(`/api/tax-quarters/${quarterId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      setQuarters((prev) => prev.map((q) => (q.id === quarterId ? { ...q, status: updated.status } : q)));
    } catch (e) {
      setError(errorMessage(e, "Failed to update status"));
    }
  }

  async function addMapping() {
    if (!newMappingCategory || !newMappingHmrc) return;
    setSavingMapping(true);
    try {
      const mapping = await clientApi<CategoryMapping>("/api/category-mappings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lineItemCategoryId: newMappingCategory,
          hmrcCategoryId: newMappingHmrc,
        }),
      });
      setMappings((prev) => {
        const filtered = prev.filter((m) => m.lineItemCategoryId !== newMappingCategory);
        return [...filtered, mapping];
      });
      setNewMappingCategory("");
      setNewMappingHmrc("");
    } catch (e) {
      setError(errorMessage(e, "Failed to save mapping"));
    } finally {
      setSavingMapping(false);
    }
  }

  async function removeMapping(lineItemCategoryId: string) {
    try {
      await clientApi(`/api/category-mappings/${lineItemCategoryId}`, { method: "DELETE" });
      setMappings((prev) => prev.filter((m) => m.lineItemCategoryId !== lineItemCategoryId));
    } catch (e) {
      setError(errorMessage(e, "Failed to remove mapping"));
    }
  }

  async function handleFormPreferenceChange(value: string) {
    setSavingFormPreference(true);
    try {
      const patch = value === "auto" ? { taxFormPreference: null } : { taxFormPreference: value };
      await clientApi("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      setTaxFormPreference(value === "auto" ? null : value);
    } catch (e) {
      setError(errorMessage(e, "Failed to save form preference"));
    } finally {
      setSavingFormPreference(false);
    }
  }

  // Group quarters by tax year
  const quartersByYear = quarters.reduce<Record<number, TaxQuarterData[]>>((acc, q) => {
    (acc[q.taxYear] ??= []).push(q);
    return acc;
  }, {});

  const availableCategories = CATEGORY_OPTIONS.filter(
    (cat) => !mappings.some((m) => m.lineItemCategoryId === cat),
  );

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Accounting method */}
      <div>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Accounting method</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Cash basis records income when received and expenses when paid.
          Accruals basis records them when invoiced.
        </p>
        <Field label="Method" htmlFor="accountingMethod" className="mt-3">
          <Select
            id="accountingMethod"
            value={accountingMethod}
            onChange={(e) => onChangeAccountingMethod(e.target.value)}
          >
            <option value="cash">Cash basis</option>
            <option value="accruals">Accruals basis</option>
          </Select>
        </Field>
      </div>

      {/* Quarter management */}
      <div className="border-t border-slate-100 pt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <CalendarDays className="size-4 text-primary-600" aria-hidden /> Tax quarters
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          UK tax years run 6 April to 5 April. Create quarters to track income and expenses for HMRC MTD.
        </p>

        <div className="mt-3 flex items-end gap-3">
          <Field label="Tax year" htmlFor="taxYear">
            <input
              id="taxYear"
              type="number"
              min={2000}
              max={2100}
              value={taxYearInput}
              onChange={(e) => setTaxYearInput(e.target.value)}
              className="h-10 w-24 rounded-lg border border-slate-500 px-3 text-sm"
            />
          </Field>
          <Button
            type="button"
            variant="secondary"
            loading={ensuring}
            loadingLabel="Creating…"
            onClick={() => void ensureQuarters()}
          >
            <Plus className="size-4" aria-hidden /> Create / refresh quarters
          </Button>
        </div>

        {Object.keys(quartersByYear).length === 0 ? (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">
            No tax quarters yet. Enter a tax year and click &ldquo;Create / refresh quarters&rdquo; to get started.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {Object.entries(quartersByYear)
              .sort(([a], [b]) => Number(b) - Number(a))
              .map(([year, qs]) => (
                <div key={year}>
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                    Tax year {Number(year) - 1}/{String(year).slice(-2)}
                  </h4>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {qs.map((q) => (
                      <div
                        key={q.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 dark:text-zinc-200">
                            {QUARTER_LABELS[q.quarter - 1]}
                          </span>
                          <span className="ml-2 text-xs text-slate-500 dark:text-zinc-400">
                            {new Date(q.startDate).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short",
                            })}{" "}
                            –{" "}
                            {new Date(q.endDate).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                          <span className="ml-2 text-xs text-slate-500 dark:text-zinc-400">
                            ({q._count.expenses} expense{q._count.expenses !== 1 ? "s" : ""})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[q.status] ?? "bg-slate-100 text-slate-700"}`}>
                            {q.status}
                          </span>
                          <select
                            value={q.status}
                            onChange={(e) => void updateStatus(q.id, e.target.value)}
                            className="h-7 rounded border border-slate-200 px-1 text-xs"
                            aria-label={`Change status for ${QUARTER_LABELS[q.quarter - 1]}`}
                          >
                            <option value="OPEN">Open</option>
                            <option value="CURRENT">Current</option>
                            <option value="CLOSED">Closed</option>
                            <option value="SUBMITTED">Submitted</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Category mapping */}
      <div className="border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => setMappingsExpanded(!mappingsExpanded)}
          className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200"
        >
          {mappingsExpanded ? (
            <ChevronUp className="size-4 text-primary-600" aria-hidden />
          ) : (
            <ChevronDown className="size-4 text-primary-600" aria-hidden />
          )}
          Category mapping (quotation line items → HMRC)
        </button>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Map your quotation line item categories to HMRC expense categories for the quarterly summary.
        </p>

        {mappingsExpanded && (
          <div className="mt-3 space-y-4">
            {/* Form detection banner */}
            <div className="rounded-lg bg-blue-50 px-3 py-2">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-blue-800">
                    {taxFormPreference ? (
                      <>
                        Using <span className="font-semibold">{taxFormPreference}</span> (full) form
                        (manually overridden from auto-detected {detectedForm}).
                      </>
                    ) : (
                      <>
                        Based on your annual turnover of <span className="font-semibold">{penceToGBP(turnoverPence)}</span>,
                        you&apos;ll need the <span className="font-semibold">{detectedForm}</span> form.
                      </>
                    )}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <Field label="Tax form" htmlFor="taxFormPref" className="!mb-0">
                      <Select
                        id="taxFormPref"
                        value={taxFormPreference ?? "auto"}
                        onChange={(e) => void handleFormPreferenceChange(e.target.value)}
                        disabled={savingFormPreference}
                        className="!h-8 !text-xs"
                      >
                        <option value="auto">Auto-detect ({penceToGBP(turnoverPence)} turnover)</option>
                        <option value="SA103S">SA103S — short (under £90,000)</option>
                        <option value="SA103F">SA103F — full (£90,000+)</option>
                      </Select>
                    </Field>
                  </div>
                </div>
              </div>
            </div>

            {/* Existing mappings grouped by box */}
            {mappingsByBox.length > 0 ? (
              <div className="space-y-3">
                {mappingsByBox.map(({ box, items }) => (
                  <div key={box.box}>
                    <h5 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      {box.box !== "—" ? `Box ${box.box}` : ""} — {box.label}
                    </h5>
                    <div className="mt-1 space-y-1">
                      {items.map((m) => (
                        <div
                          key={m.lineItemCategoryId}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                        >
                          <span className="text-sm text-slate-700 dark:text-zinc-300">
                            <span className="font-medium">
                              {CATEGORY_LABELS[m.lineItemCategoryId as keyof typeof CATEGORY_LABELS] ?? m.lineItemCategoryId}
                            </span>
                            {" → "}
                            <span className="text-primary-700 dark:text-primary-400">{m.hmrcCategory.name}</span>
                            {m.hmrcCategory.isDisallowable && (
                              <span className="ml-1.5 inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                Disallowable
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => void removeMapping(m.lineItemCategoryId)}
                            className="rounded p-1 text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove mapping for ${m.lineItemCategoryId}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-zinc-400">No category mappings configured yet.</p>
            )}

            {/* Add new mapping */}
            {availableCategories.length > 0 && (
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Line item category" htmlFor="newMappingCat">
                  <Select
                    id="newMappingCat"
                    value={newMappingCategory}
                    onChange={(e) => setNewMappingCategory(e.target.value)}
                  >
                    <option value="">Select…</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="HMRC category" htmlFor="newMappingHmrc">
                  <Select
                    id="newMappingHmrc"
                    value={newMappingHmrc}
                    onChange={(e) => setNewMappingHmrc(e.target.value)}
                  >
                    <option value="">Select…</option>
                    {activeBoxes.map((box) => {
                      const cats = availableHmrcForForm.filter((c) => box.codes.includes(c.code));
                      if (cats.length === 0) return null;
                      return (
                        <optgroup key={box.box} label={`Box ${box.box} — ${box.label}`}>
                          {cats.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}{cat.isDisallowable ? " (disallowable)" : ""}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </Select>
                </Field>
                <Button
                  type="button"
                  variant="secondary"
                  loading={savingMapping}
                  loadingLabel="Saving…"
                  disabled={!newMappingCategory || !newMappingHmrc}
                  onClick={() => void addMapping()}
                >
                  Add mapping
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
