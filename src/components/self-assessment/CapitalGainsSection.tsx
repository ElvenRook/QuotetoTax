"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingDown, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface CGRecord {
  id: string;
  assetDescription: string;
  category: string;
  acquisitionDate: string | null;
  acquisitionCostPence: number;
  disposalDate: string | null;
  disposalProceedsPence: number;
  allowableCostsPence: number;
}

const EMPTY_FORM = { assetDescription: "", category: "OTHER", acquisitionDate: "", acquisitionCostPence: 0, disposalDate: "", disposalProceedsPence: 0, allowableCostsPence: 0 };

const CATEGORIES = [
  { v: "LISTED_SHARES", l: "Listed Shares & Securities", desc: "Shares on a recognised stock exchange (e.g. LSE, AIM)" },
  { v: "UNLISTED_SHARES", l: "Unlisted Shares", desc: "Shares in private companies not on a stock exchange" },
  { v: "RESIDENTIAL", l: "Residential Property", desc: "Sale of UK residential property (may be subject to CGT)"},
  { v: "OTHER", l: "Other Assets", desc: "Land, business assets, furniture, collectables, etc." },
  { v: "CRYPTO", l: "Cryptoassets", desc: "Bitcoin, Ethereum, NFTs, and other cryptocurrencies" },
];

export function CapitalGainsSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<CGRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => { setLoading(true); try { setRecords(await clientApi<CGRecord[]>(`/api/self-assessment/${taxYear}/capital-gains`)); } catch {} finally { setLoading(false); } }, [taxYear]);
  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: CGRecord) {
    setEditing(r.id);
    setForm({
      assetDescription: r.assetDescription,
      category: r.category,
      acquisitionDate: r.acquisitionDate ? r.acquisitionDate.split("T")[0] : "",
      acquisitionCostPence: r.acquisitionCostPence,
      disposalDate: r.disposalDate ? r.disposalDate.split("T")[0] : "",
      disposalProceedsPence: r.disposalProceedsPence,
      allowableCostsPence: r.allowableCostsPence,
    });
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.assetDescription.trim()) { setError("Asset description is required"); return; }
    setSaving(true); setError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/capital-gains`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing } : form) }); setShowForm(false); void load(); } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }
  async function handleDelete(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/capital-gains`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch {} }

  const totalGain = records.reduce((s, r) => s + (r.disposalProceedsPence - r.acquisitionCostPence - r.allowableCostsPence), 0);
  const catInfo = CATEGORIES.find((c) => c.v === form.category);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <TrendingDown className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Capital Gains (SA108)</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} disposal(s) · Net gain ${formatPenceAsGBP(totalGain)}` : "Record asset disposals"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {records.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:text-primary-300">{records.length}</span>}
          {expanded ? <ChevronUp className="size-5 text-slate-500 dark:text-zinc-400" /> : <ChevronDown className="size-5 text-slate-500" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-3 p-4">
          {loading ? <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" /></div> : (
            <>
              {records.length === 0 && !showForm && (
                <p className="text-xs text-slate-500 dark:text-zinc-400">No capital disposals recorded. Add any assets you&apos;ve sold during the tax year above the annual exempt amount (£3,000 for 2024/25). Skip if you haven&apos;t sold anything.</p>
              )}
              {records.map((r) => {
                const gain = r.disposalProceedsPence - r.acquisitionCostPence - r.allowableCostsPence;
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.assetDescription}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{CATEGORIES.find((c) => c.v === r.category)?.l ?? r.category}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div><span className="text-slate-500 dark:text-zinc-400">Proceeds</span><br /><span className="font-medium">{formatPenceAsGBP(r.disposalProceedsPence)}</span></div>
                      <div><span className="text-slate-500 dark:text-zinc-400">Cost</span><br /><span className="font-medium">{formatPenceAsGBP(r.acquisitionCostPence)}</span></div>
                      <div><span className="text-slate-500 dark:text-zinc-400">Gain/Loss</span><br /><span className={`font-medium ${gain >= 0 ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{formatPenceAsGBP(gain)}</span></div>
                    </div>
                  </div>
                );
              })}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit" : "Add"} Disposal</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Asset description</label>
                      <input
                        type="text"
                        value={form.assetDescription}
                        onChange={(e) => setForm({ ...form, assetDescription: e.target.value })}
                        placeholder="e.g. 100 shares in Acme Ltd"
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Category</label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      >
                        {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
                      </select>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">{catInfo?.desc}</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Acquisition date</label>
                      <input
                        type="date"
                        value={form.acquisitionDate}
                        onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Disposal date</label>
                      <input
                        type="date"
                        value={form.disposalDate}
                        onChange={(e) => setForm({ ...form, disposalDate: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Acquisition cost</label>
                      <MoneyInput
                        valuePence={form.acquisitionCostPence}
                        onChange={(v) => setForm({ ...form, acquisitionCostPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Disposal proceeds</label>
                      <MoneyInput
                        valuePence={form.disposalProceedsPence}
                        onChange={(v) => setForm({ ...form, disposalProceedsPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">What you sold it for (minus disposal costs like agent fees)</p>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-600">Allowable costs</label>
                      <MoneyInput
                        valuePence={form.allowableCostsPence}
                        onChange={(v) => setForm({ ...form, allowableCostsPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Original purchase price plus incidental costs (stamp duty, legal fees, etc.)</p>
                    </div>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Disposal</Button>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
