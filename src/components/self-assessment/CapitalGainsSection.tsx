"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingDown, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface CGRecord { id: string; assetDescription: string; category: string; acquisitionDate: string | null; acquisitionCostPence: number; disposalDate: string | null; disposalProceedsPence: number; allowableCostsPence: number; }
const EMPTY_FORM = { assetDescription: "", category: "other", acquisitionDate: "", acquisitionCostPence: 0, disposalDate: "", disposalProceedsPence: 0, allowableCostsPence: 0 };
const CATEGORIES = [
  { v: "shares", l: "Shares & Securities" },
  { v: "property", l: "Property" },
  { v: "other", l: "Other Assets" },
  { v: "crypto", l: "Cryptoassets" },
  { v: "chattels", l: "Chattels (over £6,000)" },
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
  function startEdit(r: CGRecord) { setEditing(r.id); setForm({ assetDescription: r.assetDescription, category: r.category, acquisitionDate: r.acquisitionDate ? r.acquisitionDate.split("T")[0] : "", acquisitionCostPence: r.acquisitionCostPence, disposalDate: r.disposalDate ? r.disposalDate.split("T")[0] : "", disposalProceedsPence: r.disposalProceedsPence, allowableCostsPence: r.allowableCostsPence }); setShowForm(true); }

  async function handleSave() {
    if (!form.assetDescription.trim()) { setError("Asset description is required"); return; }
    setSaving(true); setError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/capital-gains`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing } : form) }); setShowForm(false); void load(); } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }
  async function handleDelete(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/capital-gains`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch {} }

  const totalGain = records.reduce((s, r) => s + (r.disposalProceedsPence - r.acquisitionCostPence - r.allowableCostsPence), 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <TrendingDown className="size-4 text-slate-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Capital Gains (SA108)</h2>
            <p className="text-xs text-slate-500">{records.length > 0 ? `${records.length} disposal(s) · Net gain ${formatPenceAsGBP(totalGain)}` : "Record asset disposals"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {records.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700">{records.length}</span>}
          {expanded ? <ChevronUp className="size-5 text-slate-400" /> : <ChevronDown className="size-5 text-slate-400" />}
        </div>
      </button>
      {expanded && (
        <div className="space-y-3 p-4">
          {loading ? <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-400" /></div> : (
            <>
              {records.map((r) => {
                const gain = r.disposalProceedsPence - r.acquisitionCostPence - r.allowableCostsPence;
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{r.assetDescription}</p>
                        <p className="text-xs text-slate-500">{CATEGORIES.find((c) => c.v === r.category)?.l ?? r.category}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div><span className="text-slate-500">Proceeds</span><br /><span className="font-medium">{formatPenceAsGBP(r.disposalProceedsPence)}</span></div>
                      <div><span className="text-slate-500">Cost</span><br /><span className="font-medium">{formatPenceAsGBP(r.acquisitionCostPence)}</span></div>
                      <div><span className="text-slate-500">Gain/Loss</span><br /><span className={`font-medium ${gain >= 0 ? "text-red-600" : "text-green-600"}`}>{formatPenceAsGBP(gain)}</span></div>
                    </div>
                  </div>
                );
              })}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">{editing ? "Edit" : "Add"} Disposal</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <FP label="Asset description" v={form.assetDescription} onChange={(v) => setForm({ ...form, assetDescription: v })} />
                    <div><label className="mb-1 block text-xs font-medium text-slate-600">Category</label><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500">{CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}</select></div>
                    <FP label="Acquisition date" v={form.acquisitionDate} onChange={(v) => setForm({ ...form, acquisitionDate: v })} />
                    <FP label="Disposal date" v={form.disposalDate} onChange={(v) => setForm({ ...form, disposalDate: v })} />
                    <FM label="Acquisition cost" v={form.acquisitionCostPence} onChange={(v) => setForm({ ...form, acquisitionCostPence: v })} />
                    <FM label="Disposal proceeds" v={form.disposalProceedsPence} onChange={(v) => setForm({ ...form, disposalProceedsPence: v })} />
                    <FM label="Allowable costs" v={form.allowableCostsPence} onChange={(v) => setForm({ ...form, allowableCostsPence: v })} />
                  </div>
                  {error && <p className="text-xs text-red-600">{error}</p>}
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

function FP({ label, v, onChange }: { label: string; v: string; onChange: (s: string) => void }) {
  return (<div><label className="mb-1 block text-xs font-medium text-slate-600">{label}</label><input type="text" value={v} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" /></div>);
}
function FM({ label, v, onChange }: { label: string; v: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(v > 0 ? (v / 100).toFixed(2) : "");
  function handleBlur() { const n = parseFloat(text); onChange(Number.isFinite(n) ? Math.round(n * 100) : 0); }
  return (<div><label className="mb-1 block text-xs font-medium text-slate-600">{label}</label><input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={handleBlur} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" /></div>);
}
