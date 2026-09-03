"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Pencil, Trash2, Download, Search, Car } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { MileageFormModal } from "@/components/mileage/MileageFormModal";

interface MileageLog {
  id: string;
  date: string;
  fromAddress: string;
  toAddress: string;
  purpose: string;
  distanceMiles: number;
  ratePerMilePence: number;
  amountPence: number;
  vehicleType: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MileageSummary {
  taxYear: number;
  totalMiles: number;
  totalAmountPence: number;
  byVehicleType: Record<string, { miles: number; amountPence: number }>;
  ytdMiles: number;
  ytdAmountPence: number;
}

const VEHICLE_LABELS: Record<string, string> = {
  car: "Car/Van",
  motorcycle: "Motorcycle",
  bicycle: "Bicycle",
};

function currentTaxYear(): number {
  const now = new Date();
  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();
  const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
  return isBeforeApril6 ? year : year + 1;
}

export function MileagePage() {
  const [logs, setLogs] = useState<MileageLog[] | null>(null);
  const [summary, setSummary] = useState<MileageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  // Filters
  const [selectedYear, setSelectedYear] = useState(currentTaxYear());
  const [filterVehicle, setFilterVehicle] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  // Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingLog, setEditingLog] = useState<MileageLog | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [logsRes, summaryRes] = await Promise.all([
        clientApi<{ logs: MileageLog[] }>(`/api/mileage?year=${selectedYear}`),
        clientApi<MileageSummary>(`/api/mileage/summary?taxYear=${selectedYear}`),
      ]);
      if (!mountedRef.current) return;
      setLogs(logsRes.logs);
      setSummary(summaryRes);
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load mileage data"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [logsRes, summaryRes] = await Promise.all([
          clientApi<{ logs: MileageLog[] }>(`/api/mileage?year=${selectedYear}`),
          clientApi<MileageSummary>(`/api/mileage/summary?taxYear=${selectedYear}`),
        ]);
        if (cancelled) return;
        setLogs(logsRes.logs);
        setSummary(summaryRes);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load mileage data"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    const onPageshow = () => void loadData();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [selectedYear, loadData]);

  const filteredLogs = useMemo(() => {
    if (!logs) return [];
    return logs.filter((log) => {
      if (filterVehicle && log.vehicleType !== filterVehicle) return false;
      if (filterSearch) {
        const q = filterSearch.toLowerCase();
        if (
          !log.fromAddress.toLowerCase().includes(q) &&
          !log.toAddress.toLowerCase().includes(q) &&
          !log.purpose.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [logs, filterVehicle, filterSearch]);

  async function handleDelete(log: MileageLog) {
    if (!window.confirm(`Delete ${log.purpose} (${log.distanceMiles.toFixed(1)} miles)?`)) return;
    try {
      await clientApi(`/api/mileage/${log.id}`, { method: "DELETE" });
      setLogs((prev) => (prev ?? []).filter((l) => l.id !== log.id));
      // Reload summary
      const summaryRes = await clientApi<MileageSummary>(`/api/mileage/summary?taxYear=${selectedYear}`);
      setSummary(summaryRes);
    } catch (e) {
      setError(errorMessage(e, "Failed to delete mileage log"));
    }
  }

  function handleLogSaved() {
    setShowAddModal(false);
    setEditingLog(null);
    void loadData();
  }

  function handleExport() {
    window.open(`/api/mileage/export?taxYear=${selectedYear}`, "_blank", "noopener,noreferrer");
  }

  // Year options: current year and previous 2
  const yearOptions = useMemo(() => {
    const cy = currentTaxYear();
    return [cy, cy - 1, cy - 2];
  }, []);

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Mileage</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Mileage"
        description={summary ? `${summary.totalMiles.toFixed(1)} miles · ${formatPenceAsGBP(summary.totalAmountPence)} claimed this year` : undefined}
        icon={<Car className="size-5" />}
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} onClick={handleExport}>
              Export CSV
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => setShowAddModal(true)}>
              Log journey
            </Button>
          </>
        }
      />

      {/* Summary cards */}
      {summary && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Total miles</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{summary.totalMiles.toFixed(1)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Total claimed</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(summary.totalAmountPence)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">HMRC rate</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">
              {Object.entries(summary.byVehicleType).length > 0
                ? Object.entries(summary.byVehicleType)
                    .map(([vt, v]) => `${VEHICLE_LABELS[vt] ?? vt}: ${v.miles.toFixed(1)} mi`)
                    .join(", ")
                : "No journeys yet"}
            </p>
          </Card>
        </div>
      )}

      {/* Filters */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label="Tax year" htmlFor="year">
          <Select id="year" value={String(selectedYear)} onChange={(e) => setSelectedYear(Number(e.target.value))}>
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y - 1}/{String(y).slice(-2)}</option>
            ))}
          </Select>
        </Field>
        <Field label="Vehicle" htmlFor="filterVehicle">
          <Select id="filterVehicle" value={filterVehicle} onChange={(e) => setFilterVehicle(e.target.value)}>
            <option value="">All vehicles</option>
            <option value="car">Car/Van</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="bicycle">Bicycle</option>
          </Select>
        </Field>
        <Field label="Search" htmlFor="filterSearch">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              id="filterSearch"
              placeholder="Filter by route or purpose…"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </Field>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Log list */}
      <div className="mt-4">
        {logs === null ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            title={logs.length === 0 ? "No mileage logs yet" : "No matching logs"}
            description={logs.length === 0 ? "Start tracking your business mileage for HMRC approved rates." : "Try adjusting your filters."}
            action={logs.length === 0 ? <Button onClick={() => setShowAddModal(true)}>Log your first journey</Button> : undefined}
          />
        ) : (
          <Card>
            <div className="divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {log.fromAddress} → {log.toAddress}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(log.date).toLocaleDateString("en-GB")} · {log.purpose} · {VEHICLE_LABELS[log.vehicleType] ?? log.vehicleType}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="whitespace-nowrap text-sm font-medium text-slate-900">
                      {log.distanceMiles.toFixed(1)} mi
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatPenceAsGBP(log.amountPence)} ({(log.ratePerMilePence / 100).toFixed(0)}p/mi)
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingLog(log)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`Edit journey to ${log.toAddress}`}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(log)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete journey to ${log.toAddress}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      {/* Add/Edit modal */}
      {(showAddModal || editingLog) && (
        <MileageFormModal
          log={editingLog}
          onClose={() => { setShowAddModal(false); setEditingLog(null); }}
          onSaved={handleLogSaved}
        />
      )}
    </div>
  );
}
