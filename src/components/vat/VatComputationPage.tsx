"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calculator, Download, ChevronDown, ChevronUp } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";

interface VatRateBreakdown {
  vatRateBp: number;
  totalNetPence: number;
  totalVatPence: number;
  transactionCount: number;
}

interface VatComputation {
  id: string;
  periodStart: string;
  periodEnd: string;
  totalSalesPence: number;
  totalPurchasesPence: number;
  vatDuePence: number;
  vatReclaimedPence: number;
  netVatDuePence: number;
  salesBreakdown: VatRateBreakdown[];
  purchasesBreakdown: VatRateBreakdown[];
  computedAt: string;
}

function toDateString(d: Date): string {
  return d.toISOString().split("T")[0];
}

function currentQuarterStart(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3);
  return toDateString(new Date(now.getFullYear(), q * 3, 1));
}

function currentQuarterEnd(): string {
  return toDateString(new Date());
}

/**
 * VAT Computation page — compute VAT for a period, view history.
 * GAPROADMAP.md 5.2: VatComputationPage — compute VAT for period.
 */
export function VatComputationPage() {
  const [history, setHistory] = useState<VatComputation[]>([]);
  const [detail, setDetail] = useState<VatComputation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState(false);
  const mountedRef = useRef(true);

  const [periodStart, setPeriodStart] = useState(currentQuarterStart);
  const [periodEnd, setPeriodEnd] = useState(currentQuarterEnd);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await clientApi<{ computations: VatComputation[] }>("/api/vat/computations");
      if (!mountedRef.current) return;
      setHistory(res.computations);
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load VAT history"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await clientApi<{ computations: VatComputation[] }>("/api/vat/computations");
        if (cancelled) return;
        setHistory(res.computations);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load VAT history"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    const onPageshow = () => void loadHistory();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [loadHistory]);

  async function handleCompute() {
    setComputing(true);
    setError(null);
    setDetail(null);
    try {
      const res = await clientApi<{ computation: VatComputation }>("/api/vat/compute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodStart, periodEnd }),
      });
      if (!mountedRef.current) return;
      setDetail(res.computation);
      await loadHistory();
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to compute VAT"));
    } finally {
      if (mountedRef.current) setComputing(false);
    }
  }

  function handleExport() {
    window.open(`/api/vat/export?periodStart=${periodStart}&periodEnd=${periodEnd}`, "_blank", "noopener,noreferrer");
  }

  async function handleViewDetail(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    try {
      const res = await clientApi<{ computation: VatComputation }>(`/api/vat/computations/${id}`);
      if (!mountedRef.current) return;
      setDetail(res.computation);
      setExpandedId(id);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load computation"));
    }
  }

  const quickPeriods = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    return [
      { label: "This quarter", start: currentQuarterStart(), end: toDateString(now) },
      { label: "Q1 (Jan–Mar)", start: `${year}-01-01`, end: `${year}-03-31` },
      { label: "Q2 (Apr–Jun)", start: `${year}-04-01`, end: `${year}-06-30` },
      { label: "Q3 (Jul–Sep)", start: `${year}-07-01`, end: `${year}-09-30` },
      { label: "Q4 (Oct–Dec)", start: `${year}-10-01`, end: `${year}-12-31` },
    ];
  }, []);

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">VAT Computation</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="VAT Computation"
        description="Compute your VAT liability for a period. Your accountant can use these figures for your VAT return."
        icon={<Calculator className="size-5" />}
        actions={
          <Button variant="secondary" icon={<Download className="size-4" />} onClick={handleExport}>
            Export CSV
          </Button>
        }
      />

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Compute form */}
      <Card className="mt-4 p-4 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900">Compute VAT for a period</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Period start" htmlFor="periodStart">
            <input
              id="periodStart"
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </Field>
          <Field label="Period end" htmlFor="periodEnd">
            <input
              id="periodEnd"
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </Field>
          <div className="flex items-end">
            <Button
              loading={computing}
              loadingLabel="Computing…"
              onClick={() => void handleCompute()}
              disabled={!periodStart || !periodEnd}
            >
              Compute VAT
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {quickPeriods.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => { setPeriodStart(qp.start); setPeriodEnd(qp.end); }}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                periodStart === qp.start && periodEnd === qp.end
                  ? "border-primary-300 bg-primary-50 text-primary-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {qp.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Computation result */}
      {detail && <ComputationDetail computation={detail} />}

      {/* History */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Past computations</h2>
        {history.length === 0 ? (
          <EmptyState
            title="No VAT computations yet"
            description="Select a period above and click 'Compute VAT' to generate your first computation."
          />
        ) : (
          <div className="mt-3 space-y-3">
            {history.map((comp) => (
              <Card key={comp.id}>
                <button
                  type="button"
                  onClick={() => void handleViewDetail(comp.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">
                      {new Date(comp.periodStart).toLocaleDateString("en-GB")} – {new Date(comp.periodEnd).toLocaleDateString("en-GB")}
                    </p>
                    <p className="text-xs text-slate-500">
                      Computed {new Date(comp.computedAt).toLocaleDateString("en-GB")} · Net due: {formatPenceAsGBP(comp.netVatDuePence)}
                    </p>
                  </div>
                  <span className={cn(
                    "text-sm font-semibold",
                    comp.netVatDuePence > 0 ? "text-red-600" : comp.netVatDuePence < 0 ? "text-emerald-600" : "text-slate-900",
                  )}>
                    {formatPenceAsGBP(comp.netVatDuePence)}
                  </span>
                  {expandedId === comp.id ? <ChevronUp className="size-4 shrink-0 text-slate-400" /> : <ChevronDown className="size-4 shrink-0 text-slate-400" />}
                </button>
                {expandedId === comp.id && detail && detail.id === comp.id && (
                  <div className="border-t border-slate-100 px-4 py-4">
                    <ComputationBreakdown computation={detail} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ComputationDetail({ computation: c }: { computation: VatComputation }) {
  return (
    <Card className="mt-4 p-4 sm:p-6">
      <h2 className="text-sm font-semibold text-slate-900">Computation result</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total sales (net)" value={formatPenceAsGBP(c.totalSalesPence)} />
        <StatCard label="VAT on sales" value={formatPenceAsGBP(c.vatDuePence)} />
        <StatCard label="Total purchases (net)" value={formatPenceAsGBP(c.totalPurchasesPence)} />
        <StatCard label="VAT reclaimed" value={formatPenceAsGBP(c.vatReclaimedPence)} />
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-4">
        <p className="text-xs font-medium text-slate-500">Net VAT due</p>
        <p className={cn(
          "mt-1 text-2xl font-bold",
          c.netVatDuePence > 0 ? "text-red-600" : c.netVatDuePence < 0 ? "text-emerald-600" : "text-slate-900",
        )}>
          {formatPenceAsGBP(c.netVatDuePence)}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {c.netVatDuePence > 0 ? "You owe this to HMRC" : c.netVatDuePence < 0 ? "HMRC owes you this" : "No VAT due"}
        </p>
      </div>
      <ComputationBreakdown computation={c} />
    </Card>
  );
}

function ComputationBreakdown({ computation: c }: { computation: VatComputation }) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Sales by VAT rate</h3>
        {c.salesBreakdown.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No sales in this period</p>
        ) : (
          <div className="mt-2 divide-y divide-slate-100">
            {c.salesBreakdown.map((b) => (
              <div key={b.vatRateBp} className="flex items-center justify-between py-2">
                <div>
                  <span className="text-sm font-medium text-slate-800">{(b.vatRateBp / 100).toFixed(1)}% VAT</span>
                  <span className="ml-2 text-xs text-slate-500">({b.transactionCount} item{b.transactionCount === 1 ? "" : "s"})</span>
                </div>
                <div className="text-right text-sm">
                  <span className="text-slate-600">{formatPenceAsGBP(b.totalNetPence)} net</span>
                  <span className="ml-2 font-medium text-slate-900">{formatPenceAsGBP(b.totalVatPence)} VAT</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Purchases by VAT rate</h3>
        {c.purchasesBreakdown.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No purchases in this period</p>
        ) : (
          <div className="mt-2 divide-y divide-slate-100">
            {c.purchasesBreakdown.map((b) => (
              <div key={b.vatRateBp} className="flex items-center justify-between py-2">
                <div>
                  <span className="text-sm font-medium text-slate-800">{(b.vatRateBp / 100).toFixed(1)}% VAT</span>
                  <span className="ml-2 text-xs text-slate-500">({b.transactionCount} item{b.transactionCount === 1 ? "" : "s"})</span>
                </div>
                <div className="text-right text-sm">
                  <span className="text-slate-600">{formatPenceAsGBP(b.totalNetPence)} net</span>
                  <span className="ml-2 font-medium text-slate-900">{formatPenceAsGBP(b.totalVatPence)} VAT</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}
