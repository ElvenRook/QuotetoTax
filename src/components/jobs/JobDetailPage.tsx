"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, Trash2, Briefcase, FileText, Package } from "lucide-react";
import { PageHeader, Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { CostEntryForm } from "@/components/jobs/CostEntryForm";
import { CostBreakdownDonut } from "@/components/jobs/CostBreakdownDonut";
import { CostComparison } from "@/components/jobs/CostComparison";
import { JobTasksCard } from "@/components/jobs/JobTasksCard";
import { JobActivityFeed } from "@/components/jobs/JobActivityFeed";
import { VariationsCard } from "@/components/jobs/VariationsCard";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

interface CostEntry {
  id: string;
  type: string;
  description: string;
  amountPence: number;
  date: string;
  category: string | null;
  notes: string | null;
}

interface Job {
  id: string;
  title: string;
  status: string;
  quotationId: string;
  quotationNumber: string;
  clientName: string | null;
  invoiceId: string | null;
  totalCostsPence: number;
  invoiceTotalPence: number | null;
  profitPence: number | null;
  profitMarginBp: number | null;
  startedAt: string;
  completedAt: string | null;
  costEntries: CostEntry[];
}

const COST_TYPE_COLORS: Record<string, string> = {
  LABOUR: "bg-blue-50 text-blue-700",
  MATERIAL: "bg-amber-50 text-amber-700",
  EQUIPMENT: "bg-indigo-50 text-indigo-700",
  SUBCONTRACTOR: "bg-purple-50 text-purple-700",
  TRAVEL: "bg-teal-50 text-teal-700",
  DISPOSAL: "bg-red-50 text-red-700",
  OTHER: "bg-slate-50 text-slate-700",
};

export function JobDetailPage({ jobId }: { jobId: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAddCost, setShowAddCost] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [costBreakdown, setCostBreakdown] = useState<Record<string, number>>({});
  const [assignedAssets, setAssignedAssets] = useState<Array<{ id: string; assetId: string; assignedAt: string; asset: { id: string; name: string; status: string } }>>([]);
  const [availableAssets, setAvailableAssets] = useState<Array<{ id: string; name: string }>>([]);
  const [showAssignAsset, setShowAssignAsset] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    async function loadData() {
      try {
        const [jobData, profitData, assetsData] = await Promise.all([
          clientApi<{ job: Job }>(`/api/jobs/${jobId}`),
          clientApi<{ costBreakdown: Record<string, number> }>(`/api/jobs/${jobId}/profitability`).catch(() => null),
          clientApi<{ assigned: Array<{ id: string; assetId: string; assignedAt: string; asset: { id: string; name: string; status: string } }>; available: Array<{ id: string; name: string }> }>(`/api/jobs/${jobId}/assets`).catch(() => null),
        ]);
        if (cancelled) return;
        setJob(jobData.job);
        setCostBreakdown(profitData?.costBreakdown ?? {});
        setAssignedAssets(assetsData?.assigned ?? []);
        setAvailableAssets(assetsData?.available ?? []);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load job"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadData();
    return () => { cancelled = true; };
  }, [jobId]);

  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load]);

  useRefreshOnFocus(() => void load(), { pollMs: 30_000 });

  async function handleStatusChange(status: string) {
    try {
      await clientApi(`/api/jobs/${jobId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to update status"));
    }
  }

  async function handleDeleteCost(costId: string) {
    if (!await confirm({ title: "Delete cost entry?", message: "Delete this cost entry?", variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await clientApi(`/api/jobs/${jobId}/costs/${costId}`, { method: "DELETE" });
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to delete cost entry"));
    }
  }

  async function handleCreateInvoice() {
    if (!await confirm({ title: "Create invoice?", message: "Create an invoice from this job? This will generate a draft invoice from the cost entries.", confirmLabel: "Create" })) return;
    setCreatingInvoice(true);
    setError(null);
    try {
      const data = await clientApi<{ invoiceId: string; invoiceNumber: string }>(`/api/jobs/${jobId}/create-invoice`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      router.push(`/invoices/${data.invoiceId}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create invoice"));
    } finally {
      setCreatingInvoice(false);
    }
  }

  async function handleAssignAsset(assetId: string) {
    try {
      await clientApi(`/api/jobs/${jobId}/assets`, {
        method: "POST",
        body: JSON.stringify({ assetId }),
      });
      setShowAssignAsset(false);
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to assign asset"));
    }
  }

  async function handleUnassignAsset(assetId: string) {
    if (!await confirm({ title: "Remove asset?", message: "Remove this asset from the job?", variant: "danger", confirmLabel: "Remove" })) return;
    try {
      await clientApi(`/api/jobs/${jobId}/assets/${assetId}`, { method: "DELETE" });
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to unassign asset"));
    }
  }

  if (loading) {
    return (
      <div>
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  if (error && !job) {
    return (
      <div>
        <PageHeader title="Job" />
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        <Link href="/jobs" className="mt-4 inline-flex items-center gap-2 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
          <ArrowLeft className="size-4" /> Back to jobs
        </Link>
      </div>
    );
  }

  if (!job) return null;

  // Group costs by type
  const costsByType = job.costEntries.reduce(
    (acc, e) => {
      if (!acc[e.type]) acc[e.type] = [];
      acc[e.type].push(e);
      return acc;
    },
    {} as Record<string, CostEntry[]>,
  );

  return (
    <div>
      <Link href="/jobs" className="mb-3 inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
        <ArrowLeft className="size-4" /> Back to jobs
      </Link>

      <PageHeader
        title={job.title}
        description={`${job.quotationNumber} · ${job.clientName ?? "No client"}`}
        icon={<Briefcase className="size-5" />}
        actions={
          <div className="flex items-center gap-2">
            {job.status !== "INVOICED" && job.costEntries.length > 0 && (
              <Button
                variant="primary"
                icon={<FileText className="size-4" />}
                loading={creatingInvoice}
                loadingLabel="Creating invoice…"
                onClick={() => void handleCreateInvoice()}
              >
                Create invoice
              </Button>
            )}
            <Field label="Status" htmlFor="status" className="mb-0">
              <Select id="status" value={job.status} onChange={(e) => void handleStatusChange(e.target.value)}>
                <option value="PLANNING">Planning</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="INVOICED">Invoiced</option>
              </Select>
            </Field>
            <Button icon={<Plus className="size-4" />} onClick={() => setShowAddCost(true)}>
              Add cost
            </Button>
          </div>
        }
      />

      {/* Summary */}
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total costs</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(job.totalCostsPence)}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Invoice total</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {job.invoiceId ? (
              <Link href={`/invoices/${job.invoiceId}`} className="hover:underline">
                {job.invoiceTotalPence !== null ? formatPenceAsGBP(job.invoiceTotalPence) : "—"}
              </Link>
            ) : (
              job.invoiceTotalPence !== null ? formatPenceAsGBP(job.invoiceTotalPence) : "—"
            )}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Profit</p>
          <p className={cn("mt-1 text-lg font-semibold", (job.profitPence ?? 0) >= 0 ? "text-green-700 dark:text-green-400" : "text-red-700")}>
            {job.profitPence !== null ? formatPenceAsGBP(job.profitPence) : "—"}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Margin</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {job.profitMarginBp !== null ? `${(job.profitMarginBp / 100).toFixed(1)}%` : "—"}
          </p>
        </Card>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Tasks + activity — job project management */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <JobTasksCard jobId={jobId} quotationId={job.quotationId} />
        <JobActivityFeed jobId={jobId} />
      </div>

      {/* Change orders — approved amounts flow into the quotation */}
      <VariationsCard jobId={jobId} invoiceIssued={Boolean(job.invoiceId)} />

      {/* Cost distribution chart */}
      {Object.keys(costBreakdown).length > 0 && (
        <div className="mt-6">
          <h2 className="text-base font-semibold text-slate-900">Cost distribution</h2>
          <Card className="mt-3 p-4">
            <CostBreakdownDonut costBreakdown={costBreakdown} />
          </Card>
        </div>
      )}

      {/* Cost comparison — estimates vs actuals */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Cost comparison</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Quotation estimates vs actual cost entries by category.</p>
        <div className="mt-3">
          <CostComparison jobId={jobId} />
        </div>
      </div>

      {/* Cost breakdown */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Cost breakdown</h2>
        {job.costEntries.length === 0 ? (
          <Card className="mt-3 px-4 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
            No cost entries yet. Add costs to track job profitability.
          </Card>
        ) : (
          <div className="mt-3 space-y-4">
            {Object.entries(costsByType).map(([type, entries]) => {
              const typeTotal = entries.reduce((s, e) => s + e.amountPence, 0);
              return (
                <Card key={type}>
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${COST_TYPE_COLORS[type] ?? "bg-slate-100 text-slate-700"}`}>
                      {type}
                    </span>
                    <span className="text-sm font-medium text-slate-900">{formatPenceAsGBP(typeTotal)}</span>
                  </div>
                  <div className="divide-y divide-slate-50">
                    {entries.map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-slate-700 dark:text-zinc-300">{entry.description}</p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {new Date(entry.date).toLocaleDateString("en-GB")}
                            {entry.category ? ` · ${entry.category}` : ""}
                          </p>
                        </div>
                        <p className="text-sm font-medium text-slate-900">{formatPenceAsGBP(entry.amountPence)}</p>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCost(entry.id)}
                          className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Delete ${entry.description}`}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Assigned assets */}
      <div className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Assigned assets</h2>
          {job.status !== "INVOICED" && (
            <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setShowAssignAsset(true)}>
              Assign asset
            </Button>
          )}
        </div>
        {assignedAssets.length === 0 ? (
          <Card className="mt-3 px-4 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
            No assets assigned to this job yet.
          </Card>
        ) : (
          <Card className="mt-3">
            <div className="divide-y divide-slate-100">
              {assignedAssets.map((ja) => (
                <div key={ja.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <Link href={`/assets/${ja.assetId}`} className="min-w-0 flex-1 transition-colors hover:bg-slate-50">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{ja.asset.name}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      <Package className="mr-1 inline size-3" aria-hidden />
                      Assigned {new Date(ja.assignedAt).toLocaleDateString("en-GB")}
                    </p>
                  </Link>
                  {job.status !== "INVOICED" && (
                    <button
                      type="button"
                      onClick={() => void handleUnassignAsset(ja.assetId)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Remove ${ja.asset.name}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      {/* Assign asset modal */}
      {showAssignAsset && (
        <Card className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Assign asset</h3>
            {availableAssets.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">No available assets. Create an asset first.</p>
            ) : (
              <div className="mt-3 max-h-60 divide-y divide-slate-100 overflow-y-auto">
                {availableAssets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => void handleAssignAsset(a.id)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50"
                  >
                    <Package className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
                    <span className="text-sm font-medium text-slate-800 dark:text-zinc-200">{a.name}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="mt-4 flex justify-end">
              <Button variant="secondary" onClick={() => setShowAssignAsset(false)}>Close</Button>
            </div>
          </div>
        </Card>
      )}

      {/* Add cost modal */}
      {showAddCost && (
        <CostEntryForm
          jobId={jobId}
          availableAssets={availableAssets}
          onClose={() => setShowAddCost(false)}
          onSaved={() => { setShowAddCost(false); void load(); }}
        />
      )}
    </div>
  );
}
