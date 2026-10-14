"use client";

import { useCallback, useEffect, useState } from "react";
import { PiggyBank, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface SavingsRecord {
  id: string;
  sourceName: string;
  accountType: string;
  grossAmountPence: number;
  taxDeductedPence: number;
}

const EMPTY_FORM = { sourceName: "", accountType: "TAXED_UK", grossAmountPence: 0, taxDeductedPence: 0 };

const TYPES = [
  { v: "TAXED_UK", l: "Taxed UK interest", desc: "Interest from UK banks/building societies where tax was already deducted (most common)" },
  { v: "UNTAXED_UK", l: "Untaxed UK interest", desc: "Interest where no tax was taken — e.g. ISA, or within your personal savings allowance (£1,000 basic rate)" },
  { v: "UNTAXED_FOREIGN", l: "Untaxed foreign interest", desc: "Interest from overseas accounts — may need to declare and pay tax on this" },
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

  const load = useCallback(async () => {
    setLoading(true);
    try { setRecords(await clientApi<SavingsRecord[]>(`/api/self-assessment/${taxYear}/savings`)); } catch {} finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: SavingsRecord) {
    setEditing(r.id);
    setForm({ sourceName: r.sourceName, accountType: r.accountType, grossAmountPence: r.grossAmountPence, taxDeductedPence: r.taxDeductedPence });
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.sourceName.trim()) { setError("Source name is required"); return; }
    setSaving(true); setError(null);
    try {
      await clientApi(`/api/self-assessment/${taxYear}/savings`, {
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
      await clientApi(`/api/self-assessment/${taxYear}/savings`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      void load();
    } catch {}
  }

  const total = records.reduce((s, r) => s + r.grossAmountPence, 0);
  const totalTax = records.reduce((s, r) => s + r.taxDeductedPence, 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <PiggyBank className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Savings Interest (SA105)</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} account(s) · Gross ${formatPenceAsGBP(total)}${totalTax > 0 ? ` · Tax ${formatPenceAsGBP(totalTax)}` : ""}` : "Add bank/building society interest"}</p>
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
                <p className="text-xs text-slate-500 dark:text-zinc-400">No savings interest recorded yet. Add interest from bank accounts, building societies, or ISAs.</p>
              )}
              {records.map((r) => {
                const type = TYPES.find((t) => t.v === r.accountType);
                const net = r.grossAmountPence - r.taxDeductedPence;
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.sourceName}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{type?.l ?? r.accountType}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-zinc-400">Gross</span>
                        <br />
                        <span className="font-medium">{formatPenceAsGBP(r.grossAmountPence)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-zinc-400">Tax deducted</span>
                        <br />
                        <span className={r.taxDeductedPence > 0 ? "font-medium" : "text-slate-500 dark:text-zinc-400"}>
                          {r.taxDeductedPence > 0 ? formatPenceAsGBP(r.taxDeductedPence) : "—"}
                        </span>
                      </div>
                      {net < r.grossAmountPence && (
                        <div className="col-span-2">
                          <span className="text-slate-500 dark:text-zinc-400">Net interest</span>
                          <br />
                          <span className="font-medium text-primary-700 dark:text-primary-400">{formatPenceAsGBP(net)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit" : "Add"} Savings Interest</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Source name</label>
                      <input
                        type="text"
                        value={form.sourceName}
                        onChange={(e) => setForm({ ...form, sourceName: e.target.value })}
                        placeholder="e.g. Barclays, NatWest, Halifax"
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Account type</label>
                      <select
                        value={form.accountType}
                        onChange={(e) => setForm({ ...form, accountType: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      >
                        {TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                      </select>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">{TYPES.find((t) => t.v === form.accountType)?.desc}</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Gross interest received</label>
                      <MoneyInput
                        valuePence={form.grossAmountPence}
                        onChange={(v) => setForm({ ...form, grossAmountPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Tax already deducted</label>
                      <MoneyInput
                        valuePence={form.taxDeductedPence}
                        onChange={(v) => setForm({ ...form, taxDeductedPence: v ?? 0 })}
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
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
