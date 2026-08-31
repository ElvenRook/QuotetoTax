"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Briefcase } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface JobCosting {
  id: string;
  title: string;
  status: string;
  quotationNumber: string;
  clientName: string | null;
  totalCostsPence: number;
  invoiceTotalPence: number | null;
  profitPence: number | null;
  profitMarginBp: number | null;
  startedAt: string;
  completedAt: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  PLANNING: "bg-slate-100 text-slate-700",
  IN_PROGRESS: "bg-blue-100 text-blue-700",
  COMPLETED: "bg-green-100 text-green-700",
  INVOICED: "bg-purple-100 text-purple-700",
};

export function JobsPage() {
  const [jobs, setJobs] = useState<JobCosting[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);
  const [filterStatus, setFilterStatus] = useState("");

  const loadData = useCallback(async () => {
    try {
      const url = filterStatus ? `/api/jobs?status=${filterStatus}` : "/api/jobs";
      const data = await clientApi<{ jobs: JobCosting[] }>(url);
      if (!mountedRef.current) return;
      setJobs(data.jobs);
      setError(null);
    } catch (e) {
      if (mountedRef.current) setError(errorMessage(e, "Failed to load jobs"));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    const onPageshow = () => void loadData();
    window.addEventListener("pageshow", onPageshow);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("pageshow", onPageshow);
    };
  }, [loadData]);

  const stats = useMemo(() => {
    if (!jobs) return null;
    let totalRevenue = 0;
    let totalCosts = 0;
    let marginSum = 0;
    let marginCount = 0;
    for (const j of jobs) {
      totalRevenue += j.invoiceTotalPence ?? 0;
      totalCosts += j.totalCostsPence;
      if (j.profitMarginBp !== null) {
        marginSum += j.profitMarginBp;
        marginCount++;
      }
    }
    return {
      total: jobs.length,
      totalRevenue,
      totalCosts,
      avgMargin: marginCount > 0 ? Math.round(marginSum / marginCount) : 0,
    };
  }, [jobs]);

  if (loading) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Jobs</h1>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Jobs"
        description={stats ? `${stats.total} jobs · ${formatPenceAsGBP(stats.totalRevenue)} revenue · ${(stats.avgMargin / 100).toFixed(1)}% avg margin` : undefined}
        icon={<Briefcase className="size-5" />}
        actions={
          <Link href="/quotations" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
            <Plus className="size-4" /> View quotations
          </Link>
        }
      />

      {/* Summary cards */}
      {stats && stats.total > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Total jobs</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{stats.total}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Revenue</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(stats.totalRevenue)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Costs</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(stats.totalCosts)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Avg margin</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{(stats.avgMargin / 100).toFixed(1)}%</p>
          </Card>
        </div>
      )}

      {/* Filter */}
      <div className="mt-4 max-w-xs">
        <Field label="Status" htmlFor="filterStatus">
          <Select id="filterStatus" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="PLANNING">Planning</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="INVOICED">Invoiced</option>
          </Select>
        </Field>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="mt-4">
        {jobs === null ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : jobs.length === 0 ? (
          <EmptyState
            title="No jobs yet"
            description="Create a job from an accepted quotation to start tracking profitability."
            action={<Link href="/quotations" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">View quotations</Link>}
          />
        ) : (
          <Card>
            <div className="divide-y divide-slate-100">
              {jobs.map((job) => (
                <Link
                  key={job.id}
                  href={`/jobs/${job.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{job.title}</p>
                    <p className="text-xs text-slate-500">
                      {job.quotationNumber} · {job.clientName ?? "No client"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-slate-900">{formatPenceAsGBP(job.totalCostsPence)} cost</p>
                    {job.profitPence !== null && (
                      <p className={`text-xs font-medium ${job.profitPence >= 0 ? "text-green-600" : "text-red-600"}`}>
                        {job.profitPence >= 0 ? "+" : ""}{formatPenceAsGBP(job.profitPence)} profit
                      </p>
                    )}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[job.status] ?? "bg-slate-100 text-slate-700"}`}>
                    {job.status.replace("_", " ")}
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
