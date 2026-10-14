"use client";

import { useCallback, useEffect, useState } from "react";
import { Wrench, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface CARecord {
  id: string;
  assetName: string;
  allowanceType: string;
  originalCostPence: number;
  poolValuePence: number;
  claimAmountPence: number;
}

const EMPTY_FORM = { assetName: "", allowanceType: "AIA", originalCostPence: 0, poolValuePence: 0, claimAmountPence: 0 };

const ALLOWANCE_TYPES = [
  { v: "AIA", l: "Annual Investment Allowance (100%)", desc: "Claim 100% of the cost — no limit for 2024/25", usesPool: false },
  { v: "WDA_18", l: "Writing Down Allowance (18%)", desc: "Main rate pool — 18% on the reducing balance", usesPool: true },
  { v: "WDA_6", l: "Writing Down Allowance (6%)", desc: "Special rate pool — 6% for long-life assets, integral features", usesPool: true },
  { v: "ZERO_EMISSION_VEHICLE", l: "Zero Emission Vehicle Allowance", desc: "100% allowance for new zero-emission goods vehicles", usesPool: false },
  { v: "ZERO_EMISSION_CAR", l: "Zero Emission Car Allowance", desc: "100% first-year allowance for new zero-emission cars", usesPool: false },
  { v: "STRUCTURES", l: "Structures & Buildings Allowance", desc: "3% straight-line allowance on qualifying structures", usesPool: false },
  { v: "FIRST_YEAR", l: "First Year Allowance (100%)", desc: "100% allowance for energy-efficient equipment or R&D assets", usesPool: false },
] as const;

function calcClaim(type: string, costPence: number, poolPence: number): number {
  switch (type) {
    case "AIA":
    case "ZERO_EMISSION_VEHICLE":
    case "ZERO_EMISSION_CAR":
    case "FIRST_YEAR":
      return costPence;
    case "WDA_18":
      return Math.round(poolPence * 0.18);
    case "WDA_6":
      return Math.round(poolPence * 0.06);
    case "STRUCTURES":
      return Math.round(costPence * 0.03);
    default:
      return costPence;
  }
}

function claimDescription(type: string): string {
  switch (type) {
    case "AIA":
    case "ZERO_EMISSION_VEHICLE":
    case "ZERO_EMISSION_CAR":
    case "FIRST_YEAR":
      return "100% of original cost";
    case "WDA_18":
      return "18% of pool value";
    case "WDA_6":
      return "6% of pool value";
    case "STRUCTURES":
      return "3% of original cost";
    default:
      return "of cost";
  }
}

function isWdaType(type: string): boolean {
  return type === "WDA_18" || type === "WDA_6";
}

export function CapitalAllowancesSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<CARecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [overrideClaim, setOverrideClaim] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRecords(await clientApi<CARecord[]>(`/api/self-assessment/${taxYear}/capital-allowances`)); } catch {} finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  // Update form and auto-recompute claim when override is off
  function updateForm(patch: Partial<typeof EMPTY_FORM>) {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if (!overrideClaim) {
        next.claimAmountPence = calcClaim(next.allowanceType, next.originalCostPence, next.poolValuePence);
      }
      return next;
    });
  }

  function startAdd() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setOverrideClaim(false);
    setShowForm(true);
  }

  function startEdit(r: CARecord) {
    setEditing(r.id);
    const auto = calcClaim(r.allowanceType, r.originalCostPence, r.poolValuePence);
    const isOverridden = r.claimAmountPence !== auto;
    setOverrideClaim(isOverridden);
    setForm({
      assetName: r.assetName,
      allowanceType: r.allowanceType,
      originalCostPence: r.originalCostPence,
      poolValuePence: r.poolValuePence,
      claimAmountPence: isOverridden ? r.claimAmountPence : auto,
    });
    setShowForm(true);
  }

  function toggleOverride() {
    if (overrideClaim) {
      // Turning off override — reset to auto value
      setOverrideClaim(false);
      setForm((f) => ({ ...f, claimAmountPence: calcClaim(f.allowanceType, f.originalCostPence, f.poolValuePence) }));
    } else {
      setOverrideClaim(true);
    }
  }

  async function handleSave() {
    if (!form.assetName.trim()) { setError("Asset name is required"); return; }
    setSaving(true); setError(null);
    try {
      await clientApi(`/api/self-assessment/${taxYear}/capital-allowances`, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...form, id: editing } : form),
      });
      setShowForm(false); void load();
    } catch (e) {
      setError(errorMessage(e, "Save failed"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await clientApi(`/api/self-assessment/${taxYear}/capital-allowances`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      void load();
    } catch {}
  }

  const totalClaim = records.reduce((s, r) => s + r.claimAmountPence, 0);
  const typeInfo = ALLOWANCE_TYPES.find((t) => t.v === form.allowanceType);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <Wrench className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Capital Allowances (SA103F)</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} asset(s) · Total claim ${formatPenceAsGBP(totalClaim)}` : "Tax relief on business assets — AIA, WDA, and first-year allowances"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {records.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:text-primary-300">{records.length}</span>}
          {expanded ? <ChevronUp className="size-5 text-slate-500 dark:text-zinc-400" /> : <ChevronDown className="size-5 text-slate-500" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-3 p-4">
          {loading ? (
            <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" /></div>
          ) : (
            <>
              {records.length === 0 && !showForm && (
                <p className="text-xs text-slate-500 dark:text-zinc-400">No capital allowances recorded yet. Add business assets you&apos;ve purchased to claim tax relief.</p>
              )}
              {records.map((r) => {
                const type = ALLOWANCE_TYPES.find((t) => t.v === r.allowanceType);
                const auto = calcClaim(r.allowanceType, r.originalCostPence, r.poolValuePence);
                const wasOverridden = r.claimAmountPence !== auto;
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.assetName}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{type?.l ?? r.allowanceType}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-zinc-400">Original cost</span>
                        <br />
                        <span className="font-medium">{formatPenceAsGBP(r.originalCostPence)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-zinc-400">Pool value</span>
                        <br />
                        <span className="font-medium">{formatPenceAsGBP(r.poolValuePence)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-zinc-400">Claim</span>
                        <br />
                        <span className="font-medium text-primary-700 dark:text-primary-400">{formatPenceAsGBP(r.claimAmountPence)}</span>
                        <br />
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400">{wasOverridden ? "Manual override" : `Auto: ${claimDescription(r.allowanceType)}`}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit" : "Add"} Capital Allowance</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Asset name</label>
                      <input
                        type="text"
                        value={form.assetName}
                        onChange={(e) => updateForm({ assetName: e.target.value })}
                        placeholder="e.g. Laptop, Van, Machinery"
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Allowance type</label>
                      <select
                        value={form.allowanceType}
                        onChange={(e) => updateForm({ allowanceType: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      >
                        {ALLOWANCE_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                      </select>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">{typeInfo?.desc}</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Original cost</label>
                      <MoneyInput
                        valuePence={form.originalCostPence}
                        onChange={(v) => updateForm({ originalCostPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Written-down value (start of year)</label>
                      <MoneyInput
                        valuePence={form.poolValuePence}
                        onChange={(v) => updateForm({ poolValuePence: v ?? 0 })}
                        placeholder="0.00"
                      />
                      {!isWdaType(form.allowanceType) && (
                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Only used for Writing Down Allowance calculations</p>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-600">Allowance claimed</label>
                      {overrideClaim ? (
                        <MoneyInput
                          valuePence={form.claimAmountPence}
                          onChange={(v) => updateForm({ claimAmountPence: v ?? 0 })}
                          placeholder="0.00"
                        />
                      ) : (
                        <div className="flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 dark:bg-zinc-800 px-3">
                          <span className="text-sm font-medium text-slate-800 dark:text-zinc-200">{formatPenceAsGBP(form.claimAmountPence)}</span>
                          <span className="ml-2 text-[10px] text-slate-500 dark:text-zinc-400">Auto: {claimDescription(form.allowanceType)}</span>
                        </div>
                      )}
                      <label className="mt-1 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={overrideClaim}
                          onChange={toggleOverride}
                          className="size-3.5 rounded border-slate-500 text-primary-600 focus:ring-primary-500"
                        />
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400">Manual override</span>
                      </label>
                    </div>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Capital Allowance</Button>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
