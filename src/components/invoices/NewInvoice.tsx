"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus, Check, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/display";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/inputs";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

interface AcceptedQuote {
  id: string;
  quoteNumber: string;
  title: string;
  grandTotalPence: number | null;
  client: string | null;
  updatedAt: Date;
}

export function NewInvoice({ acceptedQuotations }: { acceptedQuotations: AcceptedQuote[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"quote" | "blank">(acceptedQuotations.length > 0 ? "quote" : "blank");

  const [quoteId, setQuoteId] = useState(acceptedQuotations[0]?.id ?? "");
  const [client, setClient] = useState<PickableClient | null>(null);
  const [clientIsBusiness, setClientIsBusiness] = useState<"business" | "consumer">("business");
  const [title, setTitle] = useState("");
  const [paymentDueDays, setPaymentDueDays] = useState("30");
  const [isCisReverseCharge, setIsCisReverseCharge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);

  const selectedQuote = acceptedQuotations.find((q) => q.id === quoteId) ?? null;

  async function create() {
    setBusy(true);
    setError(null);
    setFieldErr(null);
    try {
      if (mode === "quote") {
        // One-click quote → job → invoice: auto-create a job from the accepted
        // quote (copies line items as initial costs), then invoice from the job.
        // This guarantees the invoice reflects the job's cost data, and the job
        // stays available for tracking extra costs, variations and profitability.
        const jobData = await clientApi<{ job: { id: string } }>(`/api/quotations/${quoteId}/accept-to-job`, {
          method: "POST",
        });
        const invData = await clientApi<{ invoiceId: string }>(`/api/jobs/${jobData.job.id}/create-invoice`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentDueDays: Number(paymentDueDays) || 30 }),
        });
        router.push(`/invoices/${invData.invoiceId}`);
      } else {
        const data = await clientApi<{ invoice?: { id: string } }>("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId: client?.id ?? null,
            clientIsBusiness: clientIsBusiness === "business",
            isCisReverseCharge,
            paymentDueDays: Number(paymentDueDays) || 30,
            title: title || undefined,
          }),
        });
        router.push(`/invoices/${data?.invoice?.id}`);
      }
      router.refresh();
    } catch (e) {
      const fe = fieldErrors(e);
      if (fe) setFieldErr(fe);
      else setError(errorMessage(e, "Could not create the invoice"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        {acceptedQuotations.length > 0 ? (
          <Card className="p-4 sm:p-6">
            <div className="flex gap-2">
              {(["quote", "blank"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors",
                    mode === m
                      ? "border-primary-700 bg-primary-50 text-primary-800 dark:border-primary-500 dark:bg-primary-900/40 dark:text-primary-300"
                      : "border-slate-300 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800",
                  )}
                >
                  {m === "quote" ? <FileText className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                  {m === "quote" ? "From an accepted quotation" : "Blank invoice"}
                </button>
              ))}
            </div>

            {mode === "quote" ? (
              <div className="mt-4">
                <Field label="Accepted quotation">
                  <Select value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
                    {acceptedQuotations.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quoteNumber} · {q.title || "Untitled"} · {formatPenceAsGBP(q.grandTotalPence ?? 0)}
                      </option>
                    ))}
                  </Select>
                </Field>
                {selectedQuote ? (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    <p className="font-medium text-slate-800 dark:text-zinc-200">{selectedQuote.title || selectedQuote.quoteNumber}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {selectedQuote.client ? selectedQuote.client : "No client"} · total {formatPenceAsGBP(selectedQuote.grandTotalPence ?? 0)}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                      This creates a job from the quotation, then generates the invoice from the job. You can add extra costs to the job before sending the invoice.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Client" className="sm:col-span-2">
                  <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
                </Field>
                <Field label="Title" error={fieldErr?.title?.[0]}>
                  <Input invalid={!!fieldErr?.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Refurbishment, Jan" />
                </Field>
                <Field label="Client type">
                  <Select value={clientIsBusiness} onChange={(e) => setClientIsBusiness(e.target.value as "business" | "consumer")}>
                    <option value="business">Business (B2B)</option>
                    <option value="consumer">Consumer (B2C)</option>
                  </Select>
                </Field>
                <Field label="CIS reverse charge" groupLabel>
                  <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
                    <input type="checkbox" checked={isCisReverseCharge} onChange={(e) => setIsCisReverseCharge(e.target.checked)} className="mt-1 size-4" />
                    <span>CIS subcontractor (Section 55A)</span>
                  </label>
                </Field>
              </div>
            )}
          </Card>
        ) : (
          <Card className="p-4 sm:p-6">
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              No accepted quotations yet. Create a blank invoice below, or accept a quotation to a job first - the job is where costs are added.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Client" className="sm:col-span-2">
                <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
              </Field>
              <Field label="Title" error={fieldErr?.title?.[0]}>
                <Input invalid={!!fieldErr?.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Refurbishment, Jan" />
              </Field>
              <Field label="Client type">
                <Select value={clientIsBusiness} onChange={(e) => setClientIsBusiness(e.target.value as "business" | "consumer")}>
                  <option value="business">Business (B2B)</option>
                  <option value="consumer">Consumer (B2C)</option>
                </Select>
              </Field>
            </div>
          </Card>
        )}
      </div>

      <div className="space-y-4">
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Create invoice</h2>
          <Field label="Payment due (days)" className="mt-3" error={fieldErr?.paymentDueDays?.[0]}>
            <Input invalid={!!fieldErr?.paymentDueDays} inputMode="numeric" value={paymentDueDays} onChange={(e) => setPaymentDueDays(e.target.value)} />
          </Field>
          {error ? (
            <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <Button
            type="button"
            className="mt-4"
            fullWidth
            loading={busy}
            loadingLabel="Creating…"
            onClick={() => void create()}
            disabled={mode === "blank" && !client}
            icon={<ArrowRight className="size-4" aria-hidden />}
          >
            Create invoice
          </Button>
          {mode === "blank" && !client ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">Select a client to continue (or leave blank to add one in the editor).</p>
          ) : null}
        </Card>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
          <Check className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden />
          Drafts save as you go. Sent invoices are locked; correct by voiding and re-issuing.
        </div>
      </div>
    </div>
  );
}