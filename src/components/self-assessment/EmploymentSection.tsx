"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface EmploymentRecord {
  id: string;
  employerName: string;
  payeReference: string | null;
  taxCode: string | null;
  dateStarted: string | null;
  dateEnded: string | null;
  grossPayPence: number;
  taxDeductedPence: number;
  nicDeductedPence: number;
  benefitsInKindPence: number;
  expensesBenefitPence: number;
  statutoryPaymentsPence: number;
}

const EMPTY_FORM = {
  employerName: "",
  payeReference: "",
  taxCode: "",
  dateStarted: "",
  dateEnded: "",
  grossPayPence: 0,
  taxDeductedPence: 0,
  nicDeductedPence: 0,
  benefitsInKindPence: 0,
  expensesBenefitPence: 0,
  statutoryPaymentsPence: 0,
};

export function EmploymentSection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<EmploymentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRecords(await clientApi<EmploymentRecord[]>(`/api/self-assessment/${taxYear}/employments`)); } catch {} finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: EmploymentRecord) {
    setEditing(r.id);
    setForm({
      employerName: r.employerName,
      payeReference: r.payeReference ?? "",
      taxCode: r.taxCode ?? "",
      dateStarted: r.dateStarted ? r.dateStarted.split("T")[0] : "",
      dateEnded: r.dateEnded ? r.dateEnded.split("T")[0] : "",
      grossPayPence: r.grossPayPence,
      taxDeductedPence: r.taxDeductedPence,
      nicDeductedPence: r.nicDeductedPence,
      benefitsInKindPence: r.benefitsInKindPence,
      expensesBenefitPence: r.expensesBenefitPence,
      statutoryPaymentsPence: r.statutoryPaymentsPence,
    });
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.employerName.trim()) { setError("Employer name is required"); return; }
    setSaving(true); setError(null);
    try {
      const body = editing ? { ...form, id: editing } : form;
      await clientApi(`/api/self-assessment/${taxYear}/employments`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      setShowForm(false); void load();
    } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    try { await clientApi(`/api/self-assessment/${taxYear}/employments`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch (e) { setError(errorMessage(e, "Delete failed")); }
  }

  const totalGross = records.reduce((s, r) => s + r.grossPayPence, 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <Briefcase className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Employment Income (SA102)</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} employer(s) · Gross ${formatPenceAsGBP(totalGross)}` : "Add PAYE employment details"}</p>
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
              {records.map((r) => (
                <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.employerName}</p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">{r.payeReference && `PAYE: ${r.payeReference}`}{r.taxCode && ` · Tax code: ${r.taxCode}`}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                      <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div><span className="text-slate-500 dark:text-zinc-400">Gross</span><br /><span className="font-medium">{formatPenceAsGBP(r.grossPayPence)}</span></div>
                    <div><span className="text-slate-500 dark:text-zinc-400">Tax</span><br /><span className="font-medium">{formatPenceAsGBP(r.taxDeductedPence)}</span></div>
                    <div><span className="text-slate-500 dark:text-zinc-400">NIC</span><br /><span className="font-medium">{formatPenceAsGBP(r.nicDeductedPence)}</span></div>
                  </div>
                </div>
              ))}

              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit Employment" : "Add Employment"}</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Employer name</label>
                      <input type="text" value={form.employerName} onChange={(e) => setForm({ ...form, employerName: e.target.value })} className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">PAYE reference</label>
                      <input type="text" value={form.payeReference} onChange={(e) => setForm({ ...form, payeReference: e.target.value })} placeholder="e.g. 123/AB456" className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">On your P60 or payslip</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Tax code</label>
                      <input type="text" value={form.taxCode} onChange={(e) => setForm({ ...form, taxCode: e.target.value })} placeholder="e.g. 1257L" className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Found on your P45/P60</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Start date</label>
                      <input type="date" value={form.dateStarted} onChange={(e) => setForm({ ...form, dateStarted: e.target.value })} className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Optional — when you started this employment</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">End date</label>
                      <input type="date" value={form.dateEnded} onChange={(e) => setForm({ ...form, dateEnded: e.target.value })} className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Leave blank if still employed</p>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Gross pay</label>
                      <MoneyInput valuePence={form.grossPayPence} onChange={(v) => setForm({ ...form, grossPayPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Total pay before deductions</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Tax deducted</label>
                      <MoneyInput valuePence={form.taxDeductedPence} onChange={(v) => setForm({ ...form, taxDeductedPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Income tax taken from payslip</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">NIC deducted</label>
                      <MoneyInput valuePence={form.nicDeductedPence} onChange={(v) => setForm({ ...form, nicDeductedPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">National Insurance contributions</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Benefits in kind</label>
                      <MoneyInput valuePence={form.benefitsInKindPence} onChange={(v) => setForm({ ...form, benefitsInKindPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Company car, private health, etc. (from P11D)</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Expenses benefit</label>
                      <MoneyInput valuePence={form.expensesBenefitPence} onChange={(v) => setForm({ ...form, expensesBenefitPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Non-SMART expenses claimed tax-free (P11D)</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Statutory payments</label>
                      <MoneyInput valuePence={form.statutoryPaymentsPence} onChange={(v) => setForm({ ...form, statutoryPaymentsPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">SSP, SMP, SPP received</p>
                    </div>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving} icon={saving ? <Loader2 className="size-3 animate-spin" /> : undefined}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Employment</Button>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
