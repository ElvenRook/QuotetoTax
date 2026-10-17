"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, MoneyInput, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";
import { useToast } from "@/lib/use-toast";
import { suggestStatus, CEST_URL, type StatusAnswers } from "@/lib/worker-calc";
import { WorkerStatusChip, type WorkerDto } from "@/components/workers/worker-ui";

const STEPS = ["Details", "Employment status", "Pay rates"] as const;

const CHECKLIST: { key: keyof StatusAnswers; label: string; hint: string }[] = [
  { key: "control", label: "They decide how the job is done (not directed task-by-task)", hint: "Points to self-employed" },
  { key: "substitution", label: "They could send a substitute if unavailable", hint: "Points to self-employed" },
  { key: "ownTools", label: "They bring their own basic hand tools", hint: "Points to self-employed" },
  { key: "financialRisk", label: "They bear financial risk (fixed price, own insurance)", hint: "Points to self-employed" },
  { key: "paymentByResults", label: "Paid by results/task, not by time worked", hint: "Points to self-employed" },
  { key: "hirerPlant", label: "You supply major plant or machinery", hint: "Points to employee" },
  { key: "integrated", label: "They work as part of your normal business", hint: "Points to employee" },
];

function parseAnswers(raw: unknown): StatusAnswers | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const keys = CHECKLIST.map((c) => c.key);
  if (!keys.every((k) => typeof o[k] === "boolean")) return null;
  return {
    control: o.control as boolean,
    substitution: o.substitution as boolean,
    ownTools: o.ownTools as boolean,
    hirerPlant: o.hirerPlant as boolean,
    financialRisk: o.financialRisk as boolean,
    paymentByResults: o.paymentByResults as boolean,
    integrated: o.integrated as boolean,
  };
}

export function WorkerForm({ worker }: { worker?: WorkerDto | null }) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [step, setStep] = useState(0);
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Step 1 — details
  const [name, setName] = useState(worker?.name ?? "");
  const [phone, setPhone] = useState(worker?.phone ?? "");
  const [email, setEmail] = useState(worker?.email ?? "");
  const [addressLine1, setAddressLine1] = useState(worker?.addressLine1 ?? "");
  const [addressLine2, setAddressLine2] = useState(worker?.addressLine2 ?? "");
  const [city, setCity] = useState(worker?.city ?? "");
  const [county, setCounty] = useState(worker?.county ?? "");
  const [postcode, setPostcode] = useState(worker?.postcode ?? "");
  const [notes, setNotes] = useState(worker?.notes ?? "");

  // Step 2 — employment status
  const [answers, setAnswers] = useState<StatusAnswers>(() =>
    parseAnswers(
      worker?.latestAssessment
        ? (JSON.parse(worker.latestAssessment.answersJson) as unknown)
        : null,
    ) ?? {
      control: false,
      substitution: false,
      ownTools: false,
      hirerPlant: false,
      financialRisk: false,
      paymentByResults: false,
      integrated: false,
    },
  );
  const [outcome, setOutcome] = useState<"SELF_EMPLOYED" | "EMPLOYEE">(
    worker?.status === "EMPLOYEE" ? "EMPLOYEE" : worker?.status === "SELF_EMPLOYED" ? "SELF_EMPLOYED" : "SELF_EMPLOYED",
  );
  const [disclaimer, setDisclaimer] = useState(false);
  const [skipAssessment, setSkipAssessment] = useState(worker ? worker.status !== "UNDETERMINED" : false);

  // Step 3 — pay rates & CIS
  const [utr, setUtr] = useState(worker?.utr ?? "");
  const [nino, setNino] = useState(worker?.nationalInsuranceNumber ?? "");
  const [verificationReference, setVerificationReference] = useState(worker?.verificationReference ?? "");
  const [cisRateBand, setCisRateBand] = useState<string>(worker?.cisRateBand ?? "");
  const [ratePence, setRatePence] = useState<number | null>(worker?.defaultRatePence ?? null);
  const [rateUnit, setRateUnit] = useState<string>(worker?.defaultRateUnit ?? "HOUR");
  const [rtwDate, setRtwDate] = useState<string>(
    worker?.rightToWorkCheckedAt ? worker.rightToWorkCheckedAt.slice(0, 10) : "",
  );

  const suggestion = useMemo(() => suggestStatus(answers), [answers]);

  function toggleAnswer(key: keyof StatusAnswers) {
    setAnswers((prev) => ({ ...prev, [key]: !prev[key] }));
    setSkipAssessment(false);
  }

  function nextFromDetails(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError("Name is required");
      return;
    }
    setStep(1);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErr(null);
    if (step < 2) return;
    startTransition(async () => {
      try {
        const base = {
          name: name.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          addressLine1: addressLine1.trim() || null,
          addressLine2: addressLine2.trim() || null,
          city: city.trim() || null,
          county: county.trim() || null,
          postcode: postcode.trim() || null,
          notes: notes.trim() || null,
          utr: utr.trim() || null,
          nationalInsuranceNumber: nino.trim() || null,
          verificationReference: verificationReference.trim() || null,
          cisRateBand: cisRateBand ? (cisRateBand as "STANDARD" | "HIGHER" | "GROSS") : null,
          defaultRatePence: ratePence,
          defaultRateUnit: rateUnit,
          rightToWorkCheckedAt: rtwDate ? new Date(rtwDate).toISOString() : null,
        };

        let targetId: string;
        if (worker) {
          await clientApi(`/api/workers/${worker.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(base),
          });
          targetId = worker.id;
        } else {
          const created = await clientApi<{ worker: WorkerDto }>("/api/workers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(base),
          });
          targetId = created.worker.id;
        }

        if (!skipAssessment) {
          await clientApi(`/api/workers/${targetId}/assessments`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              answers,
              outcome,
              disclaimerAccepted: disclaimer,
              cestUrl: CEST_URL,
            }),
          });
        }

        toast.success(worker ? "Worker updated" : "Worker created");
        router.push(`/workers/${targetId}`);
      } catch (err) {
        const fe = fieldErrors(err);
        if (fe) setFieldErr(fe);
        else setFormError(errorMessage(err, "Could not save the worker"));
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <nav aria-label="Wizard steps" className="flex flex-wrap gap-2">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => i < step && setStep(i)}
            disabled={i > step}
            aria-current={i === step ? "step" : undefined}
            className={
              i === step
                ? "rounded-full bg-primary-700 px-4 py-2 text-sm font-medium text-white dark:bg-primary-700"
                : i < step
                  ? "flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  : "rounded-full border border-slate-200 px-4 py-2 text-sm text-slate-400 dark:border-zinc-800 dark:text-zinc-600"
            }
          >
            {i < step ? <CheckCircle2 aria-hidden className="size-4" /> : null}
            {i + 1}. {label}
          </button>
        ))}
      </nav>

      {formError ? (
        <Card role="alert" className="border-red-200 p-4 text-sm text-red-600 dark:border-red-900 dark:text-red-400">
          {formError}
        </Card>
      ) : null}

      {step === 0 ? (
        <Card className="flex flex-col gap-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Worker details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="wf-name" required>
              <Input id="wf-name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            </Field>
            <Field label="Phone" htmlFor="wf-phone" optional>
              <Input id="wf-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            </Field>
            <Field label="Email" htmlFor="wf-email" optional>
              <Input id="wf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </Field>
            <Field label="Postcode" htmlFor="wf-postcode" optional>
              <Input id="wf-postcode" value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" />
            </Field>
            <Field label="Address line 1" htmlFor="wf-a1" optional>
              <Input id="wf-a1" value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} autoComplete="address-line1" />
            </Field>
            <Field label="Address line 2" htmlFor="wf-a2" optional>
              <Input id="wf-a2" value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} autoComplete="address-line2" />
            </Field>
            <Field label="Town / city" htmlFor="wf-city" optional>
              <Input id="wf-city" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
            </Field>
            <Field label="County" htmlFor="wf-county" optional>
              <Input id="wf-county" value={county} onChange={(e) => setCounty(e.target.value)} autoComplete="address-level1" />
            </Field>
          </div>
          <Field label="Notes" htmlFor="wf-notes" optional>
            <Textarea id="wf-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div>
            <Button type="button" size="md" onClick={nextFromDetails}>
              Continue
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="flex flex-col gap-4 p-4 sm:p-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Employment status</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
              Work through the checklist with the worker. This records <em>your</em> determination for the engagement —
              it is not a declaration to HMRC. For borderline cases run HMRC&apos;s official{" "}
              <a
                href={CEST_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary-700 underline dark:text-primary-400"
              >
                CEST tool <ExternalLink aria-hidden className="size-3.5" />
              </a>{" "}
              and record the result here.
            </p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-slate-800 dark:text-zinc-200">Status checklist</legend>
            {CHECKLIST.map((item) => (
              <label
                key={item.key}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 dark:border-zinc-700"
              >
                <input
                  type="checkbox"
                  className="mt-1 size-5"
                  checked={answers[item.key]}
                  onChange={() => toggleAnswer(item.key)}
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900 dark:text-zinc-100">{item.label}</span>
                  <span className="block text-xs text-slate-500 dark:text-zinc-400">{item.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-zinc-700 dark:bg-zinc-900/50">
            <p className="text-sm text-slate-600 dark:text-zinc-300">
              Suggested outcome:{" "}
              <span className="font-semibold">
                {suggestion === "SELF_EMPLOYED" ? "Self-employed (CIS)" : suggestion === "EMPLOYEE" ? "Employee (PAYE casual)" : "Undetermined"}
              </span>{" "}
              — this is a weighted nudge only; confirm below.
            </p>
            <div className="mt-3 flex flex-wrap gap-4">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-900 dark:text-zinc-100">
                <input
                  type="radio"
                  name="outcome"
                  className="size-5"
                  checked={outcome === "SELF_EMPLOYED"}
                  onChange={() => setOutcome("SELF_EMPLOYED")}
                />
                Self-employed (CIS subcontractor)
              </label>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-900 dark:text-zinc-100">
                <input
                  type="radio"
                  name="outcome"
                  className="size-5"
                  checked={outcome === "EMPLOYEE"}
                  onChange={() => setOutcome("EMPLOYEE")}
                />
                Employee (PAYE casual)
              </label>
            </div>
            <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
              <input
                type="checkbox"
                className="mt-0.5 size-5"
                checked={disclaimer}
                onChange={(e) => setDisclaimer(e.target.checked)}
              />
              <span>
                I understand this records my own determination for this engagement. QuotetoTax does not decide employment
                status for me, and misclassifying a worker can carry an HMRC penalty of up to £3,000 per worker.
              </span>
            </label>
            <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
              <input
                type="checkbox"
                className="size-5"
                checked={skipAssessment}
                onChange={(e) => setSkipAssessment(e.target.checked)}
              />
              Leave status as &ldquo;Not assessed&rdquo; for now
            </label>
          </div>

          {fieldErr?.outcome ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {Array.isArray(fieldErr.outcome) ? fieldErr.outcome.join(" ") : fieldErr.outcome}
            </p>
          ) : null}
          {fieldErr?.disclaimerAccepted ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {Array.isArray(fieldErr.disclaimerAccepted) ? fieldErr.disclaimerAccepted.join(" ") : fieldErr.disclaimerAccepted}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="md" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button
              type="button"
              size="md"
              onClick={() => setStep(2)}
              disabled={!skipAssessment && !disclaimer}
            >
              Continue
            </Button>
            {!skipAssessment && !disclaimer ? (
              <p className="self-center text-xs text-slate-500 dark:text-zinc-400">
                Accept the disclaimer (or skip the assessment) to continue.
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="flex flex-col gap-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Pay rates &amp; tax details
          </h2>
          {worker ? <WorkerStatusChip status={worker.status} /> : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="UTR number" htmlFor="wf-utr" optional hint="Needed for CIS payments">
              <Input id="wf-utr" inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value)} maxLength={20} />
            </Field>
            <Field label="National Insurance number" htmlFor="wf-nino" optional hint="Needed for PAYE casuals">
              <Input id="wf-nino" value={nino} onChange={(e) => setNino(e.target.value)} maxLength={20} autoComplete="off" />
            </Field>
            <Field label="CIS verification reference" htmlFor="wf-vref" optional hint="HMRC verification / status-tracking ref">
              <Input id="wf-vref" value={verificationReference} onChange={(e) => setVerificationReference(e.target.value)} maxLength={40} />
            </Field>
            <Field label="CIS rate band" htmlFor="wf-band" optional hint="Default band for CIS payments (unset = gross, no deduction)">
              <Select id="wf-band" value={cisRateBand} onChange={(e) => setCisRateBand(e.target.value)}>
                <option value="">— none —</option>
                <option value="STANDARD">Standard 20%</option>
                <option value="HIGHER">Higher 30%</option>
                <option value="GROSS">Gross 0% (unverified)</option>
              </Select>
            </Field>
            <Field label="Default rate" htmlFor="wf-rate" optional>
              <MoneyInput id="wf-rate" valuePence={ratePence} onChange={setRatePence} />
            </Field>
            <Field label="Rate unit" htmlFor="wf-unit" optional>
              <Select id="wf-unit" value={rateUnit} onChange={(e) => setRateUnit(e.target.value)}>
                <option value="HOUR">Per hour</option>
                <option value="DAY">Per day</option>
                <option value="WEEK">Per week</option>
                <option value="JOB">Per job</option>
              </Select>
            </Field>
            <Field label="Right-to-work checked on" htmlFor="wf-rtw" optional>
              <Input id="wf-rtw" type="date" value={rtwDate} onChange={(e) => setRtwDate(e.target.value)} />
            </Field>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="md" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button type="submit" size="md" loading={isPending} loadingLabel="Saving…">
              {worker ? "Save changes" : "Create worker"}
            </Button>
          </div>
        </Card>
      ) : null}
    </form>
  );
}
