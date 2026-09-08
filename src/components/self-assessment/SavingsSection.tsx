"use client";

import { useCallback, useEffect, useState } from "react";
import { PiggyBank, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface SavingsRecord { id: string; sourceName: string; accountType: string; grossAmountPence: number; taxDeductedPence: number; }
const EMPTY_FORM = { sourceName: "", accountType: "TAXED_UK", grossAmountPence: 0, taxDeductedPence: 0 };
const TYPES = [
  { v: "TAXED_UK", l: "Taxed UK interest" },
  { v: "UNTAXED_UK", l: "Untaxed UK interest" },
  { v: "UNTAXED_FOREIGN", l: "Untaxed foreign interest" },
];

export function SavingsSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<SavingsRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => { setLoading(true); try { setRecords(await clientApi<SavingsRecord[]>(`/api/self-assessment/${taxYear}/savings`)); } catch {} finally { setLoading(false); } }, [taxYear]);
  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: SavingsRecord) { setEditing(r.id); setForm({ sourceName: r.sourceName, accountType: r.accountType, grossAmountPence: r.grossAmountPence, taxDeductedPence: r.taxDeductedPence }); setShowForm(true); }

  async function handleSave() {
    if (!form.sourceName.trim()) { setError("Source name is required"); return; }
    setSaving(true); setError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/savings`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing } : form) }); setShowForm(false); void load(); } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }
  async function handleDelete(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/savings`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch {} }

  const total = records.reduce((s, r) => s + r.grossAmountPence, 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <PiggyBank className="size-4 text-slate-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800">Savings Interest</h2>
            <p className="text-xs text-slate-500">{records.length > 0 ? `${records.length} account(s) · Gross ${formatPenceAsGBP(total)}` : "Add bank/building society interest"}</p>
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
              {records.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800">{r.sourceName}</p>
                    <p className="text-xs text-slate-500">{TYPES.find((t) => t.v === r.accountType)?.l ?? r.accountType}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums text-slate-700">{formatPenceAsGBP(r.grossAmountPence)}</span>
                    <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                    <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                  </div>
                </div>
              ))}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">{editing ? "Edit" : "Add"} Savings</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <FP label="Source (e.g. Barclays)" v={form.sourceName} onChange={(v) => setForm({ ...form, sourceName: v })} />
                    <div><label className="mb-1 block text-xs font-medium text-slate-600">Account type</label><select value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500">{TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></div>
                    <FM label="Gross amount" v={form.grossAmountPence} onChange={(v) => setForm({ ...form, grossAmountPence: v })} />
                    <FM label="Tax deducted" v={form.taxDeductedPence} onChange={(v) => setForm({ ...form, taxDeductedPence: v })} />
                  </div>
                  {error && <p className="text-xs text-red-600">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Savings</Button>}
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
