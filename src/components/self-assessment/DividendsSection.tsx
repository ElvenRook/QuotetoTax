"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingUp, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface DividendRecord { id: string; companyName: string; shareClass: string | null; amountPence: number; taxCreditPence: number; paymentDate: string | null; }
const EMPTY_FORM = { companyName: "", shareClass: "", amountPence: 0, taxCreditPence: 0, paymentDate: "" };

export function DividendsSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<DividendRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => { setLoading(true); try { setRecords(await clientApi<DividendRecord[]>(`/api/self-assessment/${taxYear}/dividends`)); } catch {} finally { setLoading(false); } }, [taxYear]);
  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: DividendRecord) { setEditing(r.id); setForm({ companyName: r.companyName, shareClass: r.shareClass ?? "", amountPence: r.amountPence, taxCreditPence: r.taxCreditPence, paymentDate: r.paymentDate ? r.paymentDate.split("T")[0] : "" }); setShowForm(true); }

  async function handleSave() {
    if (!form.companyName.trim()) { setError("Company name is required"); return; }
    setSaving(true); setError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/dividends`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing } : form) }); setShowForm(false); void load(); } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }
  async function handleDelete(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/dividends`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch {} }

  const total = records.reduce((s, r) => s + r.amountPence, 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <TrendingUp className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Dividend Income</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} source(s) · Total ${formatPenceAsGBP(total)}` : "Add dividend income from shares/funds"}</p>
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
                <p className="text-xs text-slate-500 dark:text-zinc-400">No dividend income recorded. Add dividends from shares, funds, or ISAs here. You can find amounts on your dividend voucher or SA302.</p>
              )}
              {records.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.companyName}</p>
                    {r.shareClass && <p className="text-xs text-slate-500 dark:text-zinc-400">{r.shareClass}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums text-slate-700 dark:text-zinc-300">{formatPenceAsGBP(r.amountPence)}</span>
                    <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                    <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                  </div>
                </div>
              ))}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit" : "Add"} Dividend</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Company name</label>
                      <input type="text" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="e.g. Acme Ltd" className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Share class</label>
                      <input type="text" value={form.shareClass} onChange={(e) => setForm({ ...form, shareClass: e.target.value })} placeholder="e.g. Ordinary" className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Optional — Ordinary, Preference, etc.</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Dividend amount</label>
                      <MoneyInput valuePence={form.amountPence} onChange={(v) => setForm({ ...form, amountPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Gross amount before tax credit</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Tax credit</label>
                      <MoneyInput valuePence={form.taxCreditPence} onChange={(v) => setForm({ ...form, taxCreditPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Usually 8.33% of gross dividend — shown on dividend voucher</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Payment date</label>
                      <input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">When the dividend was paid (from dividend voucher)</p>
                    </div>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Dividend</Button>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
