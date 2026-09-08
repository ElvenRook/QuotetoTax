"use client";

import { useCallback, useEffect, useState } from "react";
import { Landmark, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface PensionRecord { id: string; schemeName: string; schemeType: string; employerContributionsPence: number; employeeContributionsPence: number; reliefAtSourcePence: number; }
const EMPTY_PENSION = { schemeName: "", schemeType: "RELIEF_AT_SOURCE", employerContributionsPence: 0, employeeContributionsPence: 0, reliefAtSourcePence: 0 };
const PENSION_TYPES = [
  { v: "RELIEF_AT_SOURCE", l: "Relief at Source" },
  { v: "NET_PAY", l: "Net Pay Arrangement" },
  { v: "SALARY_SACRIFICE", l: "Salary Sacrifice" },
  { v: "SIPP", l: "SIPP" },
  { v: "WORKPLACE", l: "Workplace Pension" },
  { v: "OTHER", l: "Other" },
];

interface GiftAidRecord { id: string; charityName: string; donationAmountPence: number; giftAidDeclaration: boolean; }
const EMPTY_GIFT_AID = { charityName: "", donationAmountPence: 0, giftAidDeclaration: true };

export function PensionsGiftAidSection({ taxYear }: { taxYear: number }) {
  // Pensions
  const [pensionsExpanded, setPensionsExpanded] = useState(false);
  const [pensions, setPensions] = useState<PensionRecord[]>([]);
  const [pensionsLoading, setPensionsLoading] = useState(false);
  const [pensionEditing, setPensionEditing] = useState<string | null>(null);
  const [showPensionForm, setShowPensionForm] = useState(false);
  const [pensionForm, setPensionForm] = useState(EMPTY_PENSION);
  const [pensionError, setPensionError] = useState<string | null>(null);
  const [pensionSaving, setPensionSaving] = useState(false);

  // Gift Aid
  const [giftAidExpanded, setGiftAidExpanded] = useState(false);
  const [giftAids, setGiftAids] = useState<GiftAidRecord[]>([]);
  const [giftAidLoading, setGiftAidLoading] = useState(false);
  const [giftAidEditing, setGiftAidEditing] = useState<string | null>(null);
  const [showGiftAidForm, setShowGiftAidForm] = useState(false);
  const [giftAidForm, setGiftAidForm] = useState(EMPTY_GIFT_AID);
  const [giftAidError, setGiftAidError] = useState<string | null>(null);
  const [giftAidSaving, setGiftAidSaving] = useState(false);

  const loadPensions = useCallback(async () => { setPensionsLoading(true); try { setPensions(await clientApi<PensionRecord[]>(`/api/self-assessment/${taxYear}/pensions`)); } catch {} finally { setPensionsLoading(false); } }, [taxYear]);
  const loadGiftAids = useCallback(async () => { setGiftAidLoading(true); try { setGiftAids(await clientApi<GiftAidRecord[]>(`/api/self-assessment/${taxYear}/gift-aid`)); } catch {} finally { setGiftAidLoading(false); } }, [taxYear]);

  useEffect(() => { if (pensionsExpanded) void loadPensions(); }, [pensionsExpanded, loadPensions]); // eslint-disable-line react-hooks/set-state-in-effect
  useEffect(() => { if (giftAidExpanded) void loadGiftAids(); }, [giftAidExpanded, loadGiftAids]); // eslint-disable-line react-hooks/set-state-in-effect

  // Pension handlers
  function startPensionAdd() { setPensionEditing(null); setPensionForm(EMPTY_PENSION); setShowPensionForm(true); }
  function startPensionEdit(r: PensionRecord) { setPensionEditing(r.id); setPensionForm({ schemeName: r.schemeName, schemeType: r.schemeType, employerContributionsPence: r.employerContributionsPence, employeeContributionsPence: r.employeeContributionsPence, reliefAtSourcePence: r.reliefAtSourcePence }); setShowPensionForm(true); }
  async function savePension() {
    if (!pensionForm.schemeName.trim()) { setPensionError("Scheme name is required"); return; }
    setPensionSaving(true); setPensionError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/pensions`, { method: pensionEditing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pensionEditing ? { ...pensionForm, id: pensionEditing } : pensionForm) }); setShowPensionForm(false); void loadPensions(); } catch (e) { setPensionError(errorMessage(e, "Save failed")); } finally { setPensionSaving(false); }
  }
  async function deletePension(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/pensions`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void loadPensions(); } catch {} }

  // Gift Aid handlers
  function startGiftAidAdd() { setGiftAidEditing(null); setGiftAidForm(EMPTY_GIFT_AID); setShowGiftAidForm(true); }
  function startGiftAidEdit(r: GiftAidRecord) { setGiftAidEditing(r.id); setGiftAidForm({ charityName: r.charityName, donationAmountPence: r.donationAmountPence, giftAidDeclaration: r.giftAidDeclaration }); setShowGiftAidForm(true); }
  async function saveGiftAid() {
    if (!giftAidForm.charityName.trim()) { setGiftAidError("Charity name is required"); return; }
    setGiftAidSaving(true); setGiftAidError(null);
    try { await clientApi(`/api/self-assessment/${taxYear}/gift-aid`, { method: giftAidEditing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(giftAidEditing ? { ...giftAidForm, id: giftAidEditing } : giftAidForm) }); setShowGiftAidForm(false); void loadGiftAids(); } catch (e) { setGiftAidError(errorMessage(e, "Save failed")); } finally { setGiftAidSaving(false); }
  }
  async function deleteGiftAid(id: string) { try { await clientApi(`/api/self-assessment/${taxYear}/gift-aid`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); void loadGiftAids(); } catch {} }

  const totalPension = pensions.reduce((s, p) => s + p.employeeContributionsPence + p.employerContributionsPence, 0);
  const totalGiftAid = giftAids.reduce((s, g) => s + g.donationAmountPence, 0);

  return (
    <>
      {/* Pensions */}
      <Card className="overflow-hidden">
        <button type="button" onClick={() => setPensionsExpanded(!pensionsExpanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Pension Contributions</h2>
              <p className="text-xs text-slate-500">{pensions.length > 0 ? `${pensions.length} scheme(s) · Total ${formatPenceAsGBP(totalPension)}` : "Add pension scheme contributions"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pensions.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700">{pensions.length}</span>}
            {pensionsExpanded ? <ChevronUp className="size-5 text-slate-400" /> : <ChevronDown className="size-5 text-slate-400" />}
          </div>
        </button>
        {pensionsExpanded && (
          <div className="space-y-3 p-4">
            {pensionsLoading ? <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-400" /></div> : (
              <>
                {pensions.map((r) => (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{r.schemeName}</p>
                        <p className="text-xs text-slate-500">{PENSION_TYPES.find((t) => t.v === r.schemeType)?.l ?? r.schemeType}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startPensionEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void deletePension(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                      <div><span className="text-slate-500">Employee</span><br /><span className="font-medium">{formatPenceAsGBP(r.employeeContributionsPence)}</span></div>
                      <div><span className="text-slate-500">Employer</span><br /><span className="font-medium">{formatPenceAsGBP(r.employerContributionsPence)}</span></div>
                    </div>
                  </div>
                ))}
                {showPensionForm && (
                  <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-700">{pensionEditing ? "Edit" : "Add"} Pension Scheme</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <FP label="Scheme name" v={pensionForm.schemeName} onChange={(v) => setPensionForm({ ...pensionForm, schemeName: v })} />
                      <div><label className="mb-1 block text-xs font-medium text-slate-600">Type</label><select value={pensionForm.schemeType} onChange={(e) => setPensionForm({ ...pensionForm, schemeType: e.target.value })} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500">{PENSION_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></div>
                      <FM label="Employee contributions" v={pensionForm.employeeContributionsPence} onChange={(v) => setPensionForm({ ...pensionForm, employeeContributionsPence: v })} />
                      <FM label="Employer contributions" v={pensionForm.employerContributionsPence} onChange={(v) => setPensionForm({ ...pensionForm, employerContributionsPence: v })} />
                    </div>
                    {pensionError && <p className="text-xs text-red-600">{pensionError}</p>}
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" onClick={savePension} disabled={pensionSaving}>{pensionSaving ? "Saving..." : "Save"}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setShowPensionForm(false)}>Cancel</Button>
                    </div>
                  </div>
                )}
                {!showPensionForm && <Button variant="secondary" size="sm" onClick={startPensionAdd} icon={<Plus className="size-3" />}>Add Pension Scheme</Button>}
              </>
            )}
          </div>
        )}
      </Card>

      {/* Gift Aid */}
      <Card className="overflow-hidden">
        <button type="button" onClick={() => setGiftAidExpanded(!giftAidExpanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800">Gift Aid Donations</h2>
              <p className="text-xs text-slate-500">{giftAids.length > 0 ? `${giftAids.length} donation(s) · Total ${formatPenceAsGBP(totalGiftAid)}` : "Record Gift Aid donations"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {giftAids.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700">{giftAids.length}</span>}
            {giftAidExpanded ? <ChevronUp className="size-5 text-slate-400" /> : <ChevronDown className="size-5 text-slate-400" />}
          </div>
        </button>
        {giftAidExpanded && (
          <div className="space-y-3 p-4">
            {giftAidLoading ? <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-400" /></div> : (
              <>
                {giftAids.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800">{r.charityName}</p>
                      <p className="text-xs text-slate-500">{r.giftAidDeclaration ? "Declaration made" : "No declaration"}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm tabular-nums text-slate-700">{formatPenceAsGBP(r.donationAmountPence)}</span>
                      <Button variant="ghost" size="sm" onClick={() => startGiftAidEdit(r)} icon={<Pencil className="size-3" />} />
                      <Button variant="ghost" size="sm" onClick={() => void deleteGiftAid(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                    </div>
                  </div>
                ))}
                {showGiftAidForm && (
                  <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-700">{giftAidEditing ? "Edit" : "Add"} Donation</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <FP label="Charity name" v={giftAidForm.charityName} onChange={(v) => setGiftAidForm({ ...giftAidForm, charityName: v })} />
                      <FM label="Donation amount" v={giftAidForm.donationAmountPence} onChange={(v) => setGiftAidForm({ ...giftAidForm, donationAmountPence: v })} />
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={giftAidForm.giftAidDeclaration} onChange={(e) => setGiftAidForm({ ...giftAidForm, giftAidDeclaration: e.target.checked })} className="size-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500" />
                        <span className="text-xs font-medium text-slate-700">Gift Aid declaration made</span>
                      </label>
                    </div>
                    {giftAidError && <p className="text-xs text-red-600">{giftAidError}</p>}
                    <div className="flex gap-2">
                      <Button variant="primary" size="sm" onClick={saveGiftAid} disabled={giftAidSaving}>{giftAidSaving ? "Saving..." : "Save"}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setShowGiftAidForm(false)}>Cancel</Button>
                    </div>
                  </div>
                )}
                {!showGiftAidForm && <Button variant="secondary" size="sm" onClick={startGiftAidAdd} icon={<Plus className="size-3" />}>Add Donation</Button>}
              </>
            )}
          </div>
        )}
      </Card>
    </>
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
