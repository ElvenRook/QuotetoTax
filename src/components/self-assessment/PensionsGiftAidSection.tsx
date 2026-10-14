"use client";

import { useCallback, useEffect, useState } from "react";
import { Landmark, ChevronDown, ChevronUp, Plus, Trash2, Pencil, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface PensionRecord {
  id: string;
  providerName: string;
  schemeType: string;
  grossAmountPence: number;
  isOneOff: boolean;
}

const EMPTY_PENSION = {
  providerName: "",
  schemeType: "RELIEF_AT_SOURCE",
  grossAmountPence: 0,
  isOneOff: false,
};

const PENSION_TYPES = [
  { v: "RELIEF_AT_SOURCE", l: "Relief at Source", desc: "You get 20% tax relief automatically from your provider" },
  { v: "NET_PAY", l: "Net Pay Arrangement", desc: "Contributions taken before tax — no need to claim relief" },
  { v: "RETIREMENT_ANNUITY", l: "Retirement Annuity", desc: "Older policy (pre-2006) — you claim tax relief via Self Assessment" },
  { v: "OVERSEAS", l: "Overseas Pension", desc: "Contributions to a qualifying overseas pension scheme" },
];

interface GiftAidRecord {
  id: string;
  charityName: string;
  amountPence: number;
  donationDate: string | null;
}

const EMPTY_GIFT_AID = { charityName: "", amountPence: 0, donationDate: "" };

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

  const loadPensions = useCallback(async () => {
    setPensionsLoading(true);
    try { setPensions(await clientApi<PensionRecord[]>(`/api/self-assessment/${taxYear}/pensions`)); } catch {} finally { setPensionsLoading(false); }
  }, [taxYear]);

  const loadGiftAids = useCallback(async () => {
    setGiftAidLoading(true);
    try { setGiftAids(await clientApi<GiftAidRecord[]>(`/api/self-assessment/${taxYear}/gift-aid`)); } catch {} finally { setGiftAidLoading(false); }
  }, [taxYear]);

  useEffect(() => { if (pensionsExpanded) void loadPensions(); }, [pensionsExpanded, loadPensions]); // eslint-disable-line react-hooks/set-state-in-effect
  useEffect(() => { if (giftAidExpanded) void loadGiftAids(); }, [giftAidExpanded, loadGiftAids]); // eslint-disable-line react-hooks/set-state-in-effect

  // Pension handlers
  function startPensionAdd() { setPensionEditing(null); setPensionForm(EMPTY_PENSION); setShowPensionForm(true); }
  function startPensionEdit(r: PensionRecord) {
    setPensionEditing(r.id);
    setPensionForm({ providerName: r.providerName, schemeType: r.schemeType, grossAmountPence: r.grossAmountPence, isOneOff: r.isOneOff });
    setShowPensionForm(true);
  }

  async function savePension() {
    if (!pensionForm.providerName.trim()) { setPensionError("Provider name is required"); return; }
    setPensionSaving(true); setPensionError(null);
    try {
      await clientApi(`/api/self-assessment/${taxYear}/pensions`, {
        method: pensionEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pensionEditing ? { ...pensionForm, id: pensionEditing } : pensionForm),
      });
      setShowPensionForm(false); void loadPensions();
    } catch (e) {
      setPensionError(errorMessage(e, "Save failed"));
    } finally {
      setPensionSaving(false);
    }
  }

  async function deletePension(id: string) {
    try {
      await clientApi(`/api/self-assessment/${taxYear}/pensions`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      void loadPensions();
    } catch {}
  }

  // Gift Aid handlers
  function startGiftAidAdd() { setGiftAidEditing(null); setGiftAidForm(EMPTY_GIFT_AID); setShowGiftAidForm(true); }
  function startGiftAidEdit(r: GiftAidRecord) {
    setGiftAidEditing(r.id);
    setGiftAidForm({ charityName: r.charityName, amountPence: r.amountPence, donationDate: r.donationDate ? r.donationDate.split("T")[0] : "" });
    setShowGiftAidForm(true);
  }

  async function saveGiftAid() {
    if (!giftAidForm.charityName.trim()) { setGiftAidError("Charity name is required"); return; }
    setGiftAidSaving(true); setGiftAidError(null);
    try {
      await clientApi(`/api/self-assessment/${taxYear}/gift-aid`, {
        method: giftAidEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(giftAidEditing
          ? { ...giftAidForm, id: giftAidEditing, donationDate: giftAidForm.donationDate || null }
          : { ...giftAidForm, donationDate: giftAidForm.donationDate || null }),
      });
      setShowGiftAidForm(false); void loadGiftAids();
    } catch (e) {
      setGiftAidError(errorMessage(e, "Save failed"));
    } finally {
      setGiftAidSaving(false);
    }
  }

  async function deleteGiftAid(id: string) {
    try {
      await clientApi(`/api/self-assessment/${taxYear}/gift-aid`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      void loadGiftAids();
    } catch {}
  }

  const totalPension = pensions.reduce((s, p) => s + p.grossAmountPence, 0);
  const totalGiftAid = giftAids.reduce((s, g) => s + g.amountPence, 0);

  return (
    <>
      {/* Pensions */}
      <Card className="overflow-hidden">
        <button type="button" onClick={() => setPensionsExpanded(!pensionsExpanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500 dark:text-zinc-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Pension Contributions</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{pensions.length > 0 ? `${pensions.length} scheme(s) · Total ${formatPenceAsGBP(totalPension)}` : "Personal/workplace pension contributions for tax relief"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pensions.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:text-primary-300">{pensions.length}</span>}
            {pensionsExpanded ? <ChevronUp className="size-5 text-slate-500 dark:text-zinc-400" /> : <ChevronDown className="size-5 text-slate-500" />}
          </div>
        </button>
        {pensionsExpanded && (
          <div className="space-y-3 p-4">
            {pensionsLoading ? (
              <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" /></div>
            ) : (
              <>
                {pensions.length === 0 && !showPensionForm && (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">No pension schemes recorded yet. Add your workplace or personal pension contributions below.</p>
                )}
                {pensions.map((r) => (
                  <div key={r.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.providerName}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{PENSION_TYPES.find((t) => t.v === r.schemeType)?.l ?? r.schemeType}{r.isOneOff ? " · One-off" : ""}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => startPensionEdit(r)} icon={<Pencil className="size-3" />} />
                        <Button variant="ghost" size="sm" onClick={() => void deletePension(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                      </div>
                    </div>
                    <div className="mt-2">
                      <span className="text-xs text-slate-500 dark:text-zinc-400">Gross contributions</span>
                      <p className="text-sm font-medium">{formatPenceAsGBP(r.grossAmountPence)}</p>
                    </div>
                  </div>
                ))}
                {showPensionForm && (
                  <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{pensionEditing ? "Edit" : "Add"} Pension Scheme</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Provider name</label>
                        <input
                          type="text"
                          value={pensionForm.providerName}
                          onChange={(e) => setPensionForm({ ...pensionForm, providerName: e.target.value })}
                          placeholder="e.g. Aviva, Scottish Widows"
                          className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Scheme type</label>
                        <select
                          value={pensionForm.schemeType}
                          onChange={(e) => setPensionForm({ ...pensionForm, schemeType: e.target.value })}
                          className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                        >
                          {PENSION_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
                        </select>
                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-zinc-400">{PENSION_TYPES.find((t) => t.v === pensionForm.schemeType)?.desc}</p>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Total gross contributions</label>
                        <MoneyInput
                          valuePence={pensionForm.grossAmountPence}
                          onChange={(v) => setPensionForm({ ...pensionForm, grossAmountPence: v ?? 0 })}
                          placeholder="0.00"
                        />
                      </div>
                      <label className="flex items-center gap-2 self-end pb-0.5">
                        <input
                          type="checkbox"
                          checked={pensionForm.isOneOff}
                          onChange={(e) => setPensionForm({ ...pensionForm, isOneOff: e.target.checked })}
                          className="size-4 rounded border-slate-500 text-primary-600 focus:ring-primary-500"
                        />
                        <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">One-off contribution (not regular)</span>
                      </label>
                    </div>
                    {pensionError && <p className="text-xs text-red-600 dark:text-red-400">{pensionError}</p>}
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
        <button type="button" onClick={() => setGiftAidExpanded(!giftAidExpanded)} className="flex w-full items-center justify-between border-b border-slate-200 bg-slate-50 dark:bg-zinc-800 px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <Landmark className="size-4 text-slate-500 dark:text-zinc-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Gift Aid Donations</h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{giftAids.length > 0 ? `${giftAids.length} donation(s) · Total ${formatPenceAsGBP(totalGiftAid)}` : "Charitable donations — extends your basic rate band by 25%"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {giftAids.length > 0 && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:text-primary-300">{giftAids.length}</span>}
            {giftAidExpanded ? <ChevronUp className="size-5 text-slate-500 dark:text-zinc-400" /> : <ChevronDown className="size-5 text-slate-500" />}
          </div>
        </button>
        {giftAidExpanded && (
          <div className="space-y-3 p-4">
            {giftAidLoading ? (
              <div className="flex items-center justify-center py-6"><Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" /></div>
            ) : (
              <>
                {giftAids.length === 0 && !showGiftAidForm && (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">No Gift Aid donations recorded. You can claim tax relief on donations to UK charities.</p>
                )}
                {giftAids.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{r.charityName}</p>
                      {r.donationDate && <p className="text-xs text-slate-500 dark:text-zinc-400">{new Date(r.donationDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm tabular-nums text-slate-700 dark:text-zinc-300">{formatPenceAsGBP(r.amountPence)}</span>
                      <Button variant="ghost" size="sm" onClick={() => startGiftAidEdit(r)} icon={<Pencil className="size-3" />} />
                      <Button variant="ghost" size="sm" onClick={() => void deleteGiftAid(r.id)} icon={<Trash2 className="size-3 text-red-500" />} />
                    </div>
                  </div>
                ))}
                {showGiftAidForm && (
                  <div className="rounded-lg border border-primary-200 bg-primary-50/30 p-3 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{giftAidEditing ? "Edit" : "Add"} Donation</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Charity name</label>
                        <input
                          type="text"
                          value={giftAidForm.charityName}
                          onChange={(e) => setGiftAidForm({ ...giftAidForm, charityName: e.target.value })}
                          placeholder="e.g. Cancer Research UK"
                          className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Donation amount</label>
                        <MoneyInput
                          valuePence={giftAidForm.amountPence}
                          onChange={(v) => setGiftAidForm({ ...giftAidForm, amountPence: v ?? 0 })}
                          placeholder="0.00"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Donation date (optional)</label>
                        <input
                          type="date"
                          value={giftAidForm.donationDate}
                          onChange={(e) => setGiftAidForm({ ...giftAidForm, donationDate: e.target.value })}
                          className="h-9 w-full rounded-lg border border-slate-500 bg-white px-2 text-sm text-slate-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                        />
                      </div>
                    </div>
                    {giftAidError && <p className="text-xs text-red-600 dark:text-red-400">{giftAidError}</p>}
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
