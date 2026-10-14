"use client";

import { useCallback, useEffect, useState } from "react";
import { Home, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface PropertyRecord {
  id: string;
  propertyAddress: string;
  propertyType: string;
  rentReceivedPence: number;
  premiumPence: number;
  reversePremiumPence: number;
  repairsPence: number;
  agentFeesPence: number;
  insurancePence: number;
  legalFeesPence: number;
  groundRentPence: number;
  mortgageInterestPence: number;
  otherExpensesPence: number;
  isJointlyLet: boolean;
  rentARoomRelief: boolean;
}

const EMPTY_FORM = {
  propertyAddress: "",
  propertyType: "OTHER_UK",
  rentReceivedPence: 0,
  premiumPence: 0,
  reversePremiumPence: 0,
  repairsPence: 0,
  agentFeesPence: 0,
  insurancePence: 0,
  legalFeesPence: 0,
  groundRentPence: 0,
  mortgageInterestPence: 0,
  otherExpensesPence: 0,
  isJointlyLet: false,
  rentARoomRelief: false,
};

const PROPERTY_TYPES = [
  { v: "OTHER_UK", l: "UK Residential", desc: "Standard residential rental property" },
  { v: "FHL", l: "Furnished Holiday Letting", desc: "Short-term furnished holiday let (must meet HMRC criteria)" },
  { v: "FOREIGN", l: "Foreign Property", desc: "Property located outside the UK" },
];

export function PropertySection({ taxYear }: { taxYear: number }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<PropertyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRecords(await clientApi<PropertyRecord[]>(`/api/self-assessment/${taxYear}/properties`)); } catch {} finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: PropertyRecord) {
    setEditing(r.id);
    setForm({
      propertyAddress: r.propertyAddress,
      propertyType: r.propertyType,
      rentReceivedPence: r.rentReceivedPence,
      premiumPence: r.premiumPence,
      reversePremiumPence: r.reversePremiumPence,
      repairsPence: r.repairsPence,
      agentFeesPence: r.agentFeesPence,
      insurancePence: r.insurancePence,
      legalFeesPence: r.legalFeesPence,
      groundRentPence: r.groundRentPence,
      mortgageInterestPence: r.mortgageInterestPence,
      otherExpensesPence: r.otherExpensesPence,
      isJointlyLet: r.isJointlyLet,
      rentARoomRelief: r.rentARoomRelief,
    });
    setShowForm(true);
  }

  async function handleSave() {
    if (!form.propertyAddress.trim()) { setError("Address is required"); return; }
    setSaving(true); setError(null);
    try {
      const body = editing ? { ...form, id: editing } : form;
      await clientApi(`/api/self-assessment/${taxYear}/properties`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      setShowForm(false); void load();
    } catch (e) { setError(errorMessage(e, "Save failed")); } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    try { await clientApi(`/api/self-assessment/${taxYear}/properties`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch { /* */ }
  }

  const totalRent = records.reduce((s, r) => s + r.rentReceivedPence, 0);
  const typeInfo = PROPERTY_TYPES.find((t) => t.v === form.propertyType);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <Home className="size-4 text-slate-500 dark:text-zinc-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">UK Property (SA105)</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{records.length > 0 ? `${records.length} property(ies) · Rent ${formatPenceAsGBP(totalRent)}` : "Add UK rental property income"}</p>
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
                <p className="text-xs text-slate-500 dark:text-zinc-400">No property income recorded. Add rental income from UK properties here. Skip if you don&apos;t rent out property.</p>
              )}
              {records.map((r) => {
                const totalExp = r.repairsPence + r.agentFeesPence + r.insurancePence + r.legalFeesPence + r.groundRentPence + r.mortgageInterestPence + r.otherExpensesPence;
                const type = PROPERTY_TYPES.find((t) => t.v === r.propertyType);
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.propertyAddress}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{type?.l ?? r.propertyType}{r.isJointlyLet ? " · Jointly let" : ""}{r.rentARoomRelief ? " · Rent a Room" : ""}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div><span className="text-slate-500 dark:text-zinc-400">Rent received</span><br /><span className="font-medium text-green-700 dark:text-green-400">{formatPenceAsGBP(r.rentReceivedPence)}</span></div>
                      <div><span className="text-slate-500 dark:text-zinc-400">Total expenses</span><br /><span className="font-medium text-red-600 dark:text-red-400">{formatPenceAsGBP(totalExp)}</span></div>
                    </div>
                  </div>
                );
              })}

              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{editing ? "Edit" : "Add"} Property</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Property address</label>
                      <input
                        type="text"
                        value={form.propertyAddress}
                        onChange={(e) => setForm({ ...form, propertyAddress: e.target.value })}
                        placeholder="e.g. 10 Downing Street, London"
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Property type</label>
                      <select
                        value={form.propertyType}
                        onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
                        className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      >
                        {PROPERTY_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                      </select>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">{typeInfo?.desc}</p>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Rent received</label>
                    <MoneyInput
                      valuePence={form.rentReceivedPence}
                      onChange={(v) => setForm({ ...form, rentReceivedPence: v ?? 0 })}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Repairs & maintenance</label>
                      <MoneyInput valuePence={form.repairsPence} onChange={(v) => setForm({ ...form, repairsPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Letting agent fees</label>
                      <MoneyInput valuePence={form.agentFeesPence} onChange={(v) => setForm({ ...form, agentFeesPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Insurance</label>
                      <MoneyInput valuePence={form.insurancePence} onChange={(v) => setForm({ ...form, insurancePence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Legal & accountancy fees</label>
                      <MoneyInput valuePence={form.legalFeesPence} onChange={(v) => setForm({ ...form, legalFeesPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Ground rent & service charge</label>
                      <MoneyInput valuePence={form.groundRentPence} onChange={(v) => setForm({ ...form, groundRentPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Mortgage interest</label>
                      <MoneyInput valuePence={form.mortgageInterestPence} onChange={(v) => setForm({ ...form, mortgageInterestPence: v ?? 0 })} placeholder="0.00" />
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">Only the interest — not capital repayment. Basic rate tax credit is applied automatically.</p>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Other expenses</label>
                      <MoneyInput valuePence={form.otherExpensesPence} onChange={(v) => setForm({ ...form, otherExpensesPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Premium paid for lease</label>
                      <MoneyInput valuePence={form.premiumPence} onChange={(v) => setForm({ ...form, premiumPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Reverse premium received</label>
                      <MoneyInput valuePence={form.reversePremiumPence} onChange={(v) => setForm({ ...form, reversePremiumPence: v ?? 0 })} placeholder="0.00" />
                    </div>
                  </div>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.isJointlyLet}
                        onChange={(e) => setForm({ ...form, isJointlyLet: e.target.checked })}
                        className="size-4 rounded border-slate-500 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">Jointly let property</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.rentARoomRelief}
                        onChange={(e) => setForm({ ...form, rentARoomRelief: e.target.checked })}
                        className="size-4 rounded border-slate-500 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">Rent a Room Relief</span>
                    </label>
                  </div>
                  {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving} icon={saving ? <Loader2 className="size-3 animate-spin" /> : undefined}>{saving ? "Saving..." : "Save"}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                  </div>
                </div>
              )}
              {!showForm && <Button variant="secondary" size="sm" onClick={startAdd} icon={<Plus className="size-3" />}>Add Property</Button>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
