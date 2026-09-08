"use client";

import { useCallback, useEffect, useState } from "react";
import { Home, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface PropertyRecord {
  id: string;
  propertyAddress: string;
  propertyType: string;
  rentReceivedPence: number;
  repairsPence: number;
  agentFeesPence: number;
  insurancePence: number;
  legalFeesPence: number;
  groundRentPence: number;
  mortgageInterestPence: number;
  otherExpensesPence: number;
}

const EMPTY_FORM = {
  propertyAddress: "",
  propertyType: "RESIDENTIAL",
  rentReceivedPence: 0,
  repairsPence: 0,
  agentFeesPence: 0,
  insurancePence: 0,
  legalFeesPence: 0,
  groundRentPence: 0,
  mortgageInterestPence: 0,
  otherExpensesPence: 0,
};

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
    try {
      const res = await clientApi<PropertyRecord[]>(`/api/self-assessment/${taxYear}/properties`);
      setRecords(res);
    } catch { /* */ } finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (expanded) void load(); }, [expanded, load]); // eslint-disable-line react-hooks/set-state-in-effect

  function startAdd() { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); }
  function startEdit(r: PropertyRecord) {
    setEditing(r.id);
    setForm({
      propertyAddress: r.propertyAddress,
      propertyType: r.propertyType,
      rentReceivedPence: r.rentReceivedPence,
      repairsPence: r.repairsPence,
      agentFeesPence: r.agentFeesPence,
      insurancePence: r.insurancePence,
      legalFeesPence: r.legalFeesPence,
      groundRentPence: r.groundRentPence,
      mortgageInterestPence: r.mortgageInterestPence,
      otherExpensesPence: r.otherExpensesPence,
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
    try { await clientApi(`/api/self-assessment/${taxYear}/properties`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void load(); } catch (e) { setError(errorMessage(e, "Delete failed")); }
  }

  const totalRent = records.reduce((s, r) => s + r.rentReceivedPence, 0);

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setExpanded(!expanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">
        <div className="flex items-center gap-2">
          <Home className="size-4 text-slate-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800">UK Property (SA105)</h2>
            <p className="text-xs text-slate-500">{records.length > 0 ? `${records.length} property(ies) · Rent ${formatPenceAsGBP(totalRent)}` : "Add UK rental property income"}</p>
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
                const totalExp = r.repairsPence + r.agentFeesPence + r.insurancePence + r.legalFeesPence + r.groundRentPence + r.mortgageInterestPence + r.otherExpensesPence;
                return (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{r.propertyAddress}</p>
                        <p className="text-xs text-slate-500">{r.propertyType}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void handleDelete(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div><span className="text-slate-500">Rent received</span><br /><span className="font-medium text-green-700">{formatPenceAsGBP(r.rentReceivedPence)}</span></div>
                      <div><span className="text-slate-500">Total expenses</span><br /><span className="font-medium text-red-600">{formatPenceAsGBP(totalExp)}</span></div>
                    </div>
                  </div>
                );
              })}

              {showForm && (
                <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700">{editing ? "Edit Property" : "Add Property"}</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <P label="Property address" v={form.propertyAddress} onChange={(v) => setForm({ ...form, propertyAddress: v })} />
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Type</label>
                      <select value={form.propertyType} onChange={(e) => setForm({ ...form, propertyType: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500">
                        <option value="RESIDENTIAL">Residential</option>
                        <option value="FURNISHED_HOLIDAY">Furnished Holiday Letting</option>
                        <option value="COMMERCIAL">Commercial</option>
                        <option value="MIXED">Mixed Use</option>
                      </select>
                    </div>
                  </div>
                  <MP label="Rent received" v={form.rentReceivedPence} onChange={(v) => setForm({ ...form, rentReceivedPence: v })} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <MP label="Repairs" v={form.repairsPence} onChange={(v) => setForm({ ...form, repairsPence: v })} />
                    <MP label="Agent fees" v={form.agentFeesPence} onChange={(v) => setForm({ ...form, agentFeesPence: v })} />
                    <MP label="Insurance" v={form.insurancePence} onChange={(v) => setForm({ ...form, insurancePence: v })} />
                    <MP label="Legal fees" v={form.legalFeesPence} onChange={(v) => setForm({ ...form, legalFeesPence: v })} />
                    <MP label="Ground rent" v={form.groundRentPence} onChange={(v) => setForm({ ...form, groundRentPence: v })} />
                    <MP label="Mortgage interest" v={form.mortgageInterestPence} onChange={(v) => setForm({ ...form, mortgageInterestPence: v })} />
                    <MP label="Other expenses" v={form.otherExpensesPence} onChange={(v) => setForm({ ...form, otherExpensesPence: v })} />
                  </div>
                  {error && <p className="text-xs text-red-600">{error}</p>}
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

function P({ label, v, onChange }: { label: string; v: string; onChange: (s: string) => void }) {
  return (<div><label className="mb-1 block text-xs font-medium text-slate-600">{label}</label><input type="text" value={v} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" /></div>);
}

function MP({ label, v, onChange }: { label: string; v: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(v > 0 ? (v / 100).toFixed(2) : "");
  function handleBlur() { const n = parseFloat(text); onChange(Number.isFinite(n) ? Math.round(n * 100) : 0); }
  return (<div><label className="mb-1 block text-xs font-medium text-slate-600">{label}</label><input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={handleBlur} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500" /></div>);
}
