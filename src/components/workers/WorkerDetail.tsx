"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarRange, Edit3, Trash2, ClipboardList, PoundSterling } from "lucide-react";
import { PageHeader, Card, Spinner, EmptyState } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, MoneyInput, Select } from "@/components/ui/inputs";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useToast } from "@/lib/use-toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatPenceAsGBP } from "@/lib/money";
import { CEST_URL } from "@/lib/worker-calc";
import {
  WorkerStatusChip,
  PaymentStatusChip,
  CIS_BAND_LABELS,
  fmtDate,
  fmtPeriod,
  rateUnitSuffix,
  rateQuantityLabel,
  rateQuantityAbbr,
  type WorkerDto,
  type WorkerShiftDto,
  type WorkerPaymentDto,
} from "@/components/workers/worker-ui";

function toDateInput(iso: string): string {
  return iso.slice(0, 10);
}

export function WorkerDetail({ workerId }: { workerId: string }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();

  const { data, error, loading, refetch } = useAsyncData<{
    worker: WorkerDto & { latestAssessment?: { id: string; outcome: string; assessedAt: string; answersJson: string } | null };
  }>(async (signal) => clientApi(`/api/workers/${workerId}`, { signal }), [workerId]);
  useRefreshOnFocus(refetch);
  const worker = data?.worker ?? null;

  const { data: shiftsData, refetch: refetchShifts } = useAsyncData<{ shifts: WorkerShiftDto[] }>(
    async (signal) => clientApi(`/api/workers/${workerId}/shifts`, { signal }),
    [workerId],
  );
  const { data: assessmentsData, refetch: refetchAssessments } = useAsyncData<{ assessments: unknown[] }>(
    async (signal) => clientApi(`/api/workers/${workerId}/assessments`, { signal }),
    [workerId],
  );
  const { data: paymentsData, refetch: refetchPayments } = useAsyncData<{ payments: WorkerPaymentDto[] }>(
    async (signal) => clientApi(`/api/workers/payments`, { signal }),
    [],
  );
  useRefreshOnFocus(refetchPayments);

  const shifts = shiftsData?.shifts ?? [];
  const payments = (paymentsData?.payments ?? []).filter((p) => p.workerId === workerId);

  function softDelete() {
    if (!worker) return;
    void confirm({
      title: "Delete worker?",
      message: `${worker.name} will be hidden from the list. Existing shifts and payments are kept.`,
      confirmLabel: "Delete worker",
      variant: "danger",
    }).then((ok) => {
      if (!ok) return;
      startTransition(async () => {
        try {
          await clientApi(`/api/workers/${workerId}`, { method: "DELETE" });
          toast.success("Worker deleted");
          router.push("/workers");
        } catch (err) {
          toast.error(errorMessage(err, "Could not delete the worker"));
        }
      });
    });
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }
  if (error || !worker) {
    return (
      <Card role="alert" className="p-6 text-sm text-red-600 dark:text-red-400">
        {error ?? "Worker not found"}
      </Card>
    );
  }

  const isCis = worker.status === "SELF_EMPLOYED" || (worker.status === "UNDETERMINED" && !!worker.utr);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={worker.name}
        description={isCis ? "CIS subcontractor" : worker.status === "EMPLOYEE" ? "PAYE casual" : "Status not assessed"}
        icon={<CalendarRange aria-hidden className="size-6" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="md" onClick={() => router.push(`/workers/${workerId}/edit`)}>
              <Edit3 aria-hidden className="size-5" />
              Edit
            </Button>
            <Button variant="danger" size="md" onClick={softDelete} disabled={isPending}>
              <Trash2 aria-hidden className="size-5" />
              Delete
            </Button>
          </div>
        }
      />

      <Card className="flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <WorkerStatusChip status={worker.status} />
          {worker.cisRateBand ? (
            <span className="text-sm text-slate-600 dark:text-zinc-300">{CIS_BAND_LABELS[worker.cisRateBand]}</span>
          ) : null}
          {worker.defaultRatePence != null ? (
            <span className="text-sm text-slate-600 dark:text-zinc-300">
              {formatPenceAsGBP(worker.defaultRatePence)}/{rateUnitSuffix(worker.defaultRateUnit)}
            </span>
          ) : null}
        </div>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="Phone" value={worker.phone} />
          <Row label="Email" value={worker.email} />
          <Row label="Address" value={[worker.addressLine1, worker.addressLine2, worker.city, worker.county, worker.postcode].filter(Boolean).join(", ") || null} />
          <Row label="UTR" value={worker.utr} />
          <Row label="NI number" value={worker.nationalInsuranceNumber} />
          <Row label="CIS verification ref" value={worker.verificationReference} />
          <Row label="Right-to-work checked" value={worker.rightToWorkCheckedAt ? fmtDate(worker.rightToWorkCheckedAt) : null} />
          <Row label="Notes" value={worker.notes} />
        </dl>
      </Card>

      <AssessmentsCard
        assessments={assessmentsData?.assessments ?? []}
        onChanged={() => {
          refetch();
          refetchAssessments();
        }}
      />

      <ShiftsCard worker={worker} shifts={shifts} onChanged={refetchShifts} />

      <PaymentsCard payments={payments} onChanged={refetchPayments} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 text-slate-900 dark:text-zinc-100">{value || "—"}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Assessments
// ---------------------------------------------------------------------------

function AssessmentsCard({ assessments, onChanged }: { assessments: unknown[]; onChanged: () => void }) {
  return (
    <Card className="p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <ClipboardList aria-hidden className="size-5 text-slate-400 dark:text-zinc-500" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Employment-status assessments</h2>
      </div>
      {assessments.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
          No assessment recorded yet. Use{" "}
          <a href={CEST_URL} target="_blank" rel="noopener noreferrer" className="text-primary-700 underline dark:text-primary-400">
            HMRC&apos;s CEST tool
          </a>{" "}
          if you need an official check, then record the outcome when editing the worker.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {assessments.map((raw) => {
            const a = raw as { id: string; outcome: string; assessedAt: string };
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-zinc-700">
                <span className="font-medium text-slate-900 dark:text-zinc-100">
                  {a.outcome === "SELF_EMPLOYED" ? "Self-employed (CIS)" : "Employee (PAYE casual)"}
                </span>
                <span className="text-slate-500 dark:text-zinc-400">{fmtDate(a.assessedAt)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2">
        <Button variant="ghost" size="md" onClick={onChanged}>
          Refresh
        </Button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Shifts
// ---------------------------------------------------------------------------

function ShiftsCard({
  worker,
  shifts,
  onChanged,
}: {
  worker: WorkerDto;
  shifts: WorkerShiftDto[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [isPending, startTransition] = useTransition();
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const [date, setDate] = useState(() => toDateInput(new Date().toISOString()));
  const [hours, setHours] = useState("");
  // Prefill the worker's default rate only when its unit matches the form's
  // HOUR/DAY basis — a WEEK/JOB default is a different quantity, so start blank.
  const [ratePence, setRatePence] = useState<number | null>(
    worker.defaultRateUnit === "WEEK" || worker.defaultRateUnit === "JOB" ? null : worker.defaultRatePence,
  );
  const [note, setNote] = useState("");
  const [jobId, setJobId] = useState("");
  // Rate basis for the shift. The worker's default unit seeds the initial
  // choice; the toggle is always available so any shift can be hourly or day-rate.
  type RateBasis = "HOUR" | "DAY";
  const rateUnits: RateBasis[] = ["HOUR", "DAY"];
  const initialRateBasis: RateBasis =
    worker.defaultRateUnit === "DAY" ? "DAY" : "HOUR"; // WEEK/JOB defaults seed HOUR
  const [rateUnit, setRateUnit] = useState(initialRateBasis);

  function rateUnitLabel(basis: RateBasis): string {
    return basis === "DAY" ? "Day Rate" : "Hourly";
  }

  const { data: jobsData } = useAsyncData<{ jobs: Array<{ id: string; title: string }> }>(
    async (signal) => clientApi("/api/jobs", { signal }),
    [],
  );
  const jobs = jobsData?.jobs ?? [];
  const jobTitleById = new Map(jobs.map((j) => [j.id, j.title]));

  function addShift(e: FormEvent) {
    e.preventDefault();
    setFieldErr(null);
    const h = Number(hours);
    if (!rateUnits.includes(rateUnit)) {
      toast.error("Choose a rate basis for this shift.");
      return;
    }
    if (!Number.isFinite(h) || h <= 0 || ratePence == null) {
      toast.error(`Enter ${rateQuantityLabel(rateUnit).toLowerCase()} and a rate for the shift.`);
      return;
    }
    startTransition(async () => {
      try {
        await clientApi(`/api/workers/${worker.id}/shifts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: new Date(date).toISOString(),
            hours: h,
            rateUnit,
            ratePence,
            note: note.trim() || null,
            jobId: jobId || null,
          }),
        });
        toast.success("Shift added");
        setHours("");
        setNote("");
        setJobId("");
        onChanged();
      } catch (err) {
        const fe = fieldErrors(err);
        if (fe) setFieldErr(fe);
        else toast.error(errorMessage(err, "Could not add the shift"));
      }
    });
  }

  function removeShift(shift: WorkerShiftDto) {
    if (shift.paymentId) {
      toast.error("This shift is linked to a payment run — cancel the run first.");
      return;
    }
    const basis = rateUnitSuffix(shift.rateUnit);
    void confirm({
      title: "Delete shift?",
      message: `${fmtDate(shift.date)} · ${shift.hours}${rateQuantityAbbr(shift.rateUnit)} × ${formatPenceAsGBP(shift.ratePenceAtTime)}/${basis}`,
      confirmLabel: "Delete shift",
      variant: "danger",
    }).then((ok) => {
      if (!ok) return;
      startTransition(async () => {
        try {
          await clientApi(`/api/workers/shifts/${shift.id}`, { method: "DELETE" });
          toast.success("Shift deleted");
          onChanged();
        } catch (err) {
          toast.error(errorMessage(err, "Could not delete the shift"));
        }
      });
    });
  }

  const totalGross = shifts.reduce((sum, s) => sum + Math.round(s.hours * s.ratePenceAtTime), 0);

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Shifts</h2>
        <span className="text-sm text-slate-500 dark:text-zinc-400">
          {shifts.length} shift{shifts.length === 1 ? "" : "s"} · {formatPenceAsGBP(totalGross)} total gross
        </span>
      </div>

      <form onSubmit={addShift} className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-4 dark:border-zinc-700">
        <Field label="Date" htmlFor="sh-date" required>
          <Input id="sh-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div className="sm:col-span-4 flex gap-2" role="group" aria-label="Rate basis">
          {rateUnits.map((basis) => (
            <Button
              key={basis}
              type="button"
              variant={rateUnit === basis ? "primary" : "secondary"}
              size="md"
              aria-pressed={rateUnit === basis}
              onClick={() => setRateUnit(basis)}
            >
              {rateUnitLabel(basis)}
            </Button>
          ))}
        </div>
        <Field
          label={rateQuantityLabel(rateUnit)}
          htmlFor="sh-hours"
          required
          hint={`Rate per ${rateUnit.toLowerCase()}`}
        >
          <Input
            id="sh-hours"
            type="number"
            min="0.25"
            step="0.25"
            inputMode="decimal"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            required
          />
        </Field>
        <Field label={`Rate / ${rateUnit.toLowerCase()}`} htmlFor="sh-rate" required>
          <MoneyInput id="sh-rate" valuePence={ratePence} onChange={setRatePence} required />
        </Field>
        <Field label="Job" htmlFor="sh-job" optional>
          <Select id="sh-job" value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="">No job</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </Select>
        </Field>
        <Field label="Note" htmlFor="sh-note" optional>
          <Input id="sh-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
        {fieldErr ? (
          <p role="alert" className="text-sm text-red-600 sm:col-span-4 dark:text-red-400">
            {Object.values(fieldErr).flat().join(" ")}
          </p>
        ) : null}
        <div className="sm:col-span-4">
          <Button type="submit" size="md" loading={isPending} loadingLabel="Adding…">
            Add shift
          </Button>
        </div>
      </form>

      {shifts.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="No shifts yet" description="Record days worked here, then include them in a payment run." />
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {shifts.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-zinc-700"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                  {fmtDate(s.date)} · {s.hours}
                  {rateQuantityAbbr(s.rateUnit)} · {formatPenceAsGBP(s.ratePenceAtTime)}/{rateUnitSuffix(s.rateUnit)}
                </div>
                <div className="flex flex-wrap gap-x-2 text-sm text-slate-500 dark:text-zinc-400">
                  {s.jobId ? (
                    <Link href={`/jobs/${s.jobId}`} className="truncate text-primary-700 hover:underline dark:text-primary-400">
                      {jobTitleById.get(s.jobId) ?? "View job"}
                    </Link>
                  ) : null}
                  {s.note ? <span className="truncate">{s.note}</span> : null}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                  {formatPenceAsGBP(Math.round(s.hours * s.ratePenceAtTime))}
                </span>
                {s.paymentId ? (
                  <span className="text-xs text-slate-500 dark:text-zinc-400">On a run</span>
                ) : (
                  <Button
                    variant="ghost"
                    size="md"
                    aria-label={`Delete shift on ${fmtDate(s.date)}`}
                    onClick={() => removeShift(s)}
                    disabled={isPending}
                  >
                    <Trash2 aria-hidden className="size-5" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Payments (read + transitions)
// ---------------------------------------------------------------------------

function PaymentsCard({ payments, onChanged }: { payments: WorkerPaymentDto[]; onChanged: () => void }) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  function transition(p: WorkerPaymentDto, status: "APPROVED" | "PAID" | "CANCELLED") {
    startTransition(async () => {
      try {
        await clientApi(`/api/workers/payments/${p.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        toast.success(
          status === "APPROVED" ? "Payment approved" : status === "PAID" ? "Payment recorded as paid" : "Payment cancelled",
        );
        onChanged();
      } catch (err) {
        toast.error(errorMessage(err, "Could not update the payment"));
      }
    });
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <PoundSterling aria-hidden className="size-5 text-slate-400 dark:text-zinc-500" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Payments</h2>
      </div>
      {payments.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">
          No payment runs include this worker yet. Record one from the{" "}
          <Link href="/workers" className="text-primary-700 underline dark:text-primary-400">Workers list</Link>.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {payments.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-zinc-700"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">{fmtPeriod(p.periodStart, p.periodEnd)}</span>
                  <PaymentStatusChip status={p.status} />
                </div>
                <div className="text-sm text-slate-500 dark:text-zinc-400">
                  Gross {formatPenceAsGBP(p.grossPence)}
                  {p.cisDeductionPence > 0 ? ` · CIS −${formatPenceAsGBP(p.cisDeductionPence)}` : ""} · Net {formatPenceAsGBP(p.netPence)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {p.status === "DRAFT" ? (
                  <>
                    <Button size="md" variant="secondary" onClick={() => transition(p, "APPROVED")} disabled={isPending}>
                      Approve
                    </Button>
                    <Button size="md" variant="ghost" onClick={() => transition(p, "CANCELLED")} disabled={isPending}>
                      Cancel
                    </Button>
                  </>
                ) : p.status === "APPROVED" ? (
                  <>
                    <Button size="md" onClick={() => transition(p, "PAID")} disabled={isPending}>
                      Mark paid
                    </Button>
                    <Button size="md" variant="ghost" onClick={() => transition(p, "CANCELLED")} disabled={isPending}>
                      Cancel
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
