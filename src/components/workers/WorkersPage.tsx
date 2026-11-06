"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Download, Plus } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useToast } from "@/lib/use-toast";
import { formatPenceAsGBP } from "@/lib/money";
import { computeCisDeduction, cisRateBandToBp } from "@/lib/worker-calc";
import {
  WorkerStatusChip,
  PaymentStatusChip,
  fmtPeriod,
  rateUnitSuffix,
  rateQuantityLabel,
  type WorkerDto,
  type WorkerShiftDto,
  type WorkerPaymentDto,
} from "@/components/workers/worker-ui";

interface PaymentLineState {
  workerId: string;
  selected: boolean;
  hours: string;
  ratePence: number | null;
  disregardsPence: number | null;
  shiftIds: string[];
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function lastSaturday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function WorkersPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, loading, refetch } = useAsyncData<{ workers: WorkerDto[] }>(
    async (signal) => clientApi(`/api/workers?q=${encodeURIComponent(search)}`, { signal }),
    [search],
  );
  useRefreshOnFocus(refetch);
  const workers = data?.workers ?? [];

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    setSearch(q.trim());
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Workers"
        description="Casual labourers and subcontractors — employment status, shifts, and payments."
        icon={<CalendarRange aria-hidden className="size-6" />}
        actions={
          <Button size="md" onClick={() => router.push("/workers/new")}>
            <Plus aria-hidden className="size-5" />
            Add worker
          </Button>
        }
      />

      <form onSubmit={submitSearch} role="search" className="flex flex-wrap gap-2">
        <Field label="Search workers" htmlFor="worker-search" className="min-w-56 flex-1">
          <Input
            id="worker-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, phone or email"
            autoComplete="off"
          />
        </Field>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="secondary" size="md">
            Search
          </Button>
          {search ? (
            <Button type="button" variant="ghost" size="md" onClick={() => { setQ(""); setSearch(""); }}>
              Clear
            </Button>
          ) : null}
        </div>
      </form>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : error ? (
        <Card className="p-6 text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </Card>
      ) : workers.length === 0 ? (
        <EmptyState
          title={search ? "No workers match your search" : "No workers yet"}
          description={
            search
              ? "Try a different name, phone or email."
              : "Add the casuals and subcontractors you hire so you can track shifts, record payments, and keep employment-status evidence."
          }
          action={
            search ? null : (
              <Button size="md" onClick={() => router.push("/workers/new")}>
                <Plus aria-hidden className="size-5" />
                Add your first worker
              </Button>
            )
          }
        />
      ) : (
        <Card className="divide-y divide-slate-100 dark:divide-zinc-800">
          {workers.map((w) => (
            <a
              key={w.id}
              href={`/workers/${w.id}`}
              className="flex min-h-11 flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800/60"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-slate-900 dark:text-zinc-100">{w.name}</div>
                <div className="truncate text-sm text-slate-500 dark:text-zinc-400">
                  {[w.phone, w.email].filter(Boolean).join(" · ") || "No contact details"}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {w.defaultRatePence != null ? (
                  <span className="text-sm text-slate-600 dark:text-zinc-300">
                    {formatPenceAsGBP(w.defaultRatePence)}
                    <span className="text-slate-500 dark:text-zinc-400">/{rateUnitSuffix(w.defaultRateUnit)}</span>
                  </span>
                ) : null}
                <WorkerStatusChip status={w.status} />
              </div>
            </a>
          ))}
        </Card>
      )}

      <PaymentRunSection workers={workers} onChanged={refetch} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Payment run
// ---------------------------------------------------------------------------

function PaymentRunSection({ workers, onChanged }: { workers: WorkerDto[]; onChanged: () => void }) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const [periodStart, setPeriodStart] = useState(toIsoDate(lastSaturday()));
  const [periodEnd, setPeriodEnd] = useState(toIsoDate(new Date()));
  const [lines, setLines] = useState<Record<string, PaymentLineState>>({});
  const [method, setMethod] = useState<"CASH" | "BANK" | "OTHER">("BANK");
  const [showRun, setShowRun] = useState(false);

  const { data: shiftsData, refetch: refetchShifts } = useAsyncData<{ shifts: WorkerShiftDto[] }>(
    async (signal) =>
      clientApi(`/api/workers/shifts/all?from=${periodStart}&to=${periodEnd}&unpaidOnly=1`, { signal }),
    [periodStart, periodEnd],
  );
  const { data: paymentsData, refetch: refetchPayments } = useAsyncData<{ payments: WorkerPaymentDto[] }>(
    async (signal) => clientApi(`/api/workers/payments`, { signal }),
    [],
  );
  useRefreshOnFocus(refetchPayments);

  const unpaidShifts = useMemo(() => shiftsData?.shifts ?? [], [shiftsData]);
  const payments = paymentsData?.payments ?? [];
  const actionable = payments.filter((p) => p.status === "DRAFT" || p.status === "APPROVED");

  const shiftsByWorker = useMemo(() => {
    const map = new Map<string, WorkerShiftDto[]>();
    for (const s of unpaidShifts) {
      const arr = map.get(s.workerId) ?? [];
      arr.push(s);
      map.set(s.workerId, arr);
    }
    return map;
  }, [unpaidShifts]);

  function toggleWorker(w: WorkerDto) {
    setLines((prev) => {
      const existing = prev[w.id];
      if (existing) {
        const next = { ...prev };
        delete next[w.id];
        return next;
      }
      const shifts = shiftsByWorker.get(w.id) ?? [];
      const hours = shifts.reduce((sum, s) => sum + s.hours, 0);
      return {
        ...prev,
        [w.id]: {
          workerId: w.id,
          selected: true,
          hours: shifts.length > 0 ? String(hours) : "",
          ratePence: w.defaultRatePence,
          disregardsPence: 0,
          shiftIds: shifts.map((s) => s.id),
        },
      };
    });
  }

  function setLine(workerId: string, patch: Partial<PaymentLineState>) {
    setLines((prev) => (prev[workerId] ? { ...prev, [workerId]: { ...prev[workerId], ...patch } } : prev));
  }

  function linePreview(w: WorkerDto, line: PaymentLineState): { gross: number; deduction: number; net: number } {
    const shiftGross = (shiftsByWorker.get(w.id) ?? [])
      .filter((s) => line.shiftIds.includes(s.id))
      .reduce((sum, s) => sum + Math.round(s.hours * s.ratePenceAtTime), 0);
    const hours = Number(line.hours);
    const fallbackGross = Number.isFinite(hours) && hours > 0 && line.ratePence != null
      ? Math.round(hours * line.ratePence)
      : 0;
    const gross = line.shiftIds.length > 0 ? (shiftGross || fallbackGross) : fallbackGross;
    const isCis = w.status === "SELF_EMPLOYED" || (w.status === "UNDETERMINED" && !!w.utr);
    if (!isCis) return { gross, deduction: 0, net: gross };
    const band = w.cisRateBand ?? (w.utr ? "STANDARD" : "GROSS");
    const result = computeCisDeduction({
      grossPence: gross,
      disregardsPence: Math.max(0, line.disregardsPence ?? 0),
      rateBp: cisRateBandToBp(band),
    });
    return { gross, deduction: result.deductionPence, net: result.netPence };
  }

  function submitRun(e: FormEvent) {
    e.preventDefault();
    setFieldErr(null);
    const selectedLines = Object.values(lines).filter((l) => l.selected);
    if (selectedLines.length === 0) {
      toast.error("Select at least one worker to pay.");
      return;
    }
    startTransition(async () => {
      try {
        await clientApi("/api/workers/payments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            periodStart,
            periodEnd,
            method,
            lines: selectedLines.map((l) => {
              const w = workers.find((x) => x.id === l.workerId);
              const preview = w ? linePreview(w, l) : { gross: 0 };
              return {
                workerId: l.workerId,
                grossPence: preview.gross,
                cisDisregardsPence: Math.max(0, l.disregardsPence ?? 0),
                shiftIds: l.shiftIds,
              };
            }),
          }),
        });
        toast.success("Draft payment run created");
        setLines({});
        setShowRun(false);
        refetchShifts();
        refetchPayments();
        onChanged();
      } catch (err) {
        const fe = fieldErrors(err);
        if (fe) setFieldErr(fe);
        else toast.error(errorMessage(err, "Could not create the payment run"));
      }
    });
  }

  function transition(payment: WorkerPaymentDto, status: "APPROVED" | "PAID" | "CANCELLED") {
    startTransition(async () => {
      try {
        await clientApi(`/api/workers/payments/${payment.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        toast.success(
          status === "APPROVED" ? "Payment approved" : status === "PAID" ? "Payment recorded as paid" : "Payment cancelled",
        );
        refetchPayments();
        refetchShifts();
        onChanged();
      } catch (err) {
        toast.error(errorMessage(err, "Could not update the payment"));
      }
    });
  }

  function deleteDraft(payment: WorkerPaymentDto) {
    startTransition(async () => {
      try {
        await clientApi(`/api/workers/payments/${payment.id}`, { method: "DELETE" });
        toast.success("Draft payment deleted");
        refetchPayments();
        refetchShifts();
        onChanged();
      } catch (err) {
        toast.error(errorMessage(err, "Could not delete the draft payment"));
      }
    });
  }

  return (
    <>
      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Payment runs</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
              Draft → approve → paid. Paid runs post to job costing and your tax-quarter expenses automatically.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="md" onClick={() => setShowRun((s) => !s)} aria-expanded={showRun}>
              <CalendarRange aria-hidden className="size-5" />
              {showRun ? "Hide run builder" : "Record payment run"}
            </Button>
            <Button
              variant="ghost"
              size="md"
              onClick={() => window.open(`/api/workers/payroll-export?from=${periodStart}&to=${periodEnd}`, "_blank", "noopener,noreferrer")}
            >
              <Download aria-hidden className="size-5" />
              Payroll CSV
            </Button>
          </div>
        </div>

        {showRun ? (
          <form onSubmit={submitRun} className="mt-4 flex flex-col gap-4 border-t border-slate-200 pt-4 dark:border-zinc-700">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Period start" htmlFor="run-start">
                <Input id="run-start" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} required />
              </Field>
              <Field label="Period end" htmlFor="run-end">
                <Input id="run-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} required />
              </Field>
              <Field label="Payment method" htmlFor="run-method">
                <Select id="run-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                  <option value="BANK">Bank transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="OTHER">Other</option>
                </Select>
              </Field>
            </div>

            {workers.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-zinc-400">Add a worker first to record a payment run.</p>
            ) : (
              <fieldset className="flex flex-col gap-3">
                <legend className="text-sm font-medium text-slate-800 dark:text-zinc-200">Workers to pay</legend>
                {workers.map((w) => {
                  const line = lines[w.id];
                  const preview = line ? linePreview(w, line) : null;
                  const shifts = shiftsByWorker.get(w.id) ?? [];
                  const isCis = w.status === "SELF_EMPLOYED" || (w.status === "UNDETERMINED" && !!w.utr);
                  return (
                    <div key={w.id} className="rounded-lg border border-slate-200 p-3 dark:border-zinc-700">
                      <label className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-5"
                          checked={!!line}
                          onChange={() => toggleWorker(w)}
                        />
                        <span className="font-medium text-slate-900 dark:text-zinc-100">{w.name}</span>
                        <WorkerStatusChip status={w.status} />
                      </label>
                      {line ? (
                        <div className="mt-3 grid grid-cols-1 gap-3 pl-8 sm:grid-cols-3">
                          <Field label={rateQuantityLabel(w.defaultRateUnit)} htmlFor={`hours-${w.id}`} optional>
                            <Input
                              id={`hours-${w.id}`}
                              type="number"
                              min="0.25"
                              step="0.25"
                              inputMode="decimal"
                              value={line.hours}
                              onChange={(e) => setLine(w.id, { hours: e.target.value })}
                              disabled={line.shiftIds.length > 0}
                              placeholder={shifts.length > 0 ? `${line.hours || "auto"} (from shifts)` : "0"}
                            />
                          </Field>
                          <Field
                            label={`Rate / ${rateUnitSuffix(w.defaultRateUnit)}`}
                            htmlFor={`rate-${w.id}`}
                            optional
                          >
                            <MoneyInput
                              id={`rate-${w.id}`}
                              valuePence={line.ratePence}
                              onChange={(p) => setLine(w.id, { ratePence: p })}
                              disabled={line.shiftIds.length > 0}
                            />
                          </Field>
                          {isCis ? (
                            <Field
                              label="CIS disregards"
                              htmlFor={`disr-${w.id}`}
                              optional
                              hint="Materials paid by the worker — not CIS-liable"
                            >
                              <MoneyInput
                                id={`disr-${w.id}`}
                                valuePence={line.disregardsPence}
                                onChange={(p) => setLine(w.id, { disregardsPence: p })}
                              />
                            </Field>
                          ) : null}
                          {preview ? (
                            <p className="text-sm text-slate-600 dark:text-zinc-300 sm:col-span-3">
                              Gross {formatPenceAsGBP(preview.gross)}
                              {preview.deduction > 0 ? ` · CIS −${formatPenceAsGBP(preview.deduction)}` : ""}
                              {" · "}Net {formatPenceAsGBP(preview.net)}
                              {shifts.length > 0 ? ` · ${line.shiftIds.length} unpaid shift(s) linked` : ""}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </fieldset>
            )}

            {fieldErr ? (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {Object.values(fieldErr).flat().join(" ")}
              </p>
            ) : null}

            <div>
              <Button type="submit" size="md" loading={isPending} loadingLabel="Creating…">
                Create draft run
              </Button>
            </div>
          </form>
        ) : null}

        <div className="mt-4 flex flex-col gap-2">
          {actionable.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400">No draft or approved payments right now.</p>
          ) : (
            actionable.map((p) => {
              const w = workers.find((x) => x.id === p.workerId);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-zinc-700"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900 dark:text-zinc-100">{w?.name ?? "Worker"}</span>
                      <PaymentStatusChip status={p.status} />
                    </div>
                    <div className="text-sm text-slate-500 dark:text-zinc-400">
                      {fmtPeriod(p.periodStart, p.periodEnd)} · {p.regime === "CIS_SUBCONTRACTOR" ? "CIS" : "PAYE casual"}
                      {p.cisDeductionPence > 0 ? ` · CIS −${formatPenceAsGBP(p.cisDeductionPence)}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(p.netPence)}</span>
                    {p.status === "DRAFT" ? (
                      <>
                        <Button size="md" variant="secondary" onClick={() => transition(p, "APPROVED")} disabled={isPending}>
                          Approve
                        </Button>
                        <Button size="md" variant="ghost" onClick={() => transition(p, "CANCELLED")} disabled={isPending}>
                          Cancel
                        </Button>
                        <Button size="md" variant="ghost" onClick={() => deleteDraft(p)} disabled={isPending}>
                          Delete
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button size="md" onClick={() => transition(p, "PAID")} disabled={isPending}>
                          Mark paid
                        </Button>
                        <Button size="md" variant="ghost" onClick={() => transition(p, "CANCELLED")} disabled={isPending}>
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </>
  );
}
