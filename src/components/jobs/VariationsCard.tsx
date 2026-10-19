"use client";

import { useState } from "react";
import {
  Plus,
  Send,
  Check,
  X,
  Trash2,
  Pencil,
  Copy,
  RotateCcw,
  FileWarning,
} from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput } from "@/components/ui/inputs";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import { VARIATION_STATUS_LABELS, variationStatusChipClasses } from "@/lib/variations";
import type { VariationDto } from "@/server/variations";

interface VariationFormState {
  mode: "create" | "edit";
  id: string | null;
  title: string;
  description: string;
  category: string;
  amountPence: number | null;
}

const EMPTY_FORM: VariationFormState = {
  mode: "create",
  id: null,
  title: "",
  description: "",
  category: "",
  amountPence: null,
};

export function VariationsCard({
  jobId,
  invoiceIssued,
}: {
  jobId: string;
  invoiceIssued: boolean;
}) {
  const confirm = useConfirm();
  const { data, loading, error, refetch } = useAsyncData(
    async (signal) => {
      const body = await clientApi<{ variations: VariationDto[] }>(
        `/api/jobs/${jobId}/variations`,
        { signal },
      );
      return body?.variations ?? [];
    },
    [jobId],
    { errorFallback: "Failed to load variations" },
  );
  useRefreshOnFocus(refetch, { pollMs: 30_000 });

  const variations = data ?? [];

  const [form, setForm] = useState<VariationFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [sendResult, setSendResult] = useState<{ url: string; title: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [approveFor, setApproveFor] = useState<VariationDto | null>(null);
  const [approveName, setApproveName] = useState("");
  const [declineFor, setDeclineFor] = useState<VariationDto | null>(null);
  const [declineName, setDeclineName] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogSaving, setDialogSaving] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setFormError(null);
  }

  function openEdit(v: VariationDto) {
    setForm({
      mode: "edit",
      id: v.id,
      title: v.title,
      description: v.description ?? "",
      category: v.category,
      amountPence: v.amountPence,
    });
    setFormError(null);
  }

  async function submitForm() {
    if (!form) return;
    const title = form.title.trim();
    if (title.length < 3) {
      setFormError("Title must be at least 3 characters.");
      return;
    }
    if (!form.amountPence || form.amountPence <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        title,
        description: form.description.trim() ? form.description.trim() : null,
        category: form.category || undefined,
        amountPence: form.amountPence,
      };
      if (form.mode === "create") {
        await clientApi(`/api/jobs/${jobId}/variations`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } else if (form.id) {
        await clientApi(`/api/jobs/${jobId}/variations/${form.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      setForm(null);
      refetch();
    } catch (e) {
      setFormError(errorMessage(e, "Failed to save the variation"));
    } finally {
      setSaving(false);
    }
  }

  async function handleSend(v: VariationDto) {
    setActionError(null);
    try {
      const res = await clientApi<{ url: string }>(`/api/jobs/${jobId}/variations/${v.id}/send`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSendResult({ url: res.url, title: v.title });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to send the variation"));
    }
  }

  async function handleRevoke(v: VariationDto) {
    if (
      !(await confirm({
        title: "Revoke approval link?",
        message: `"${v.title}" will go back to draft and the customer's link will stop working. You can edit it and send a fresh link.`,
        confirmLabel: "Revoke link",
      }))
    ) {
      return;
    }
    setActionError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/variations/${v.id}/revoke`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to revoke the link"));
    }
  }

  async function handleDelete(v: VariationDto) {
    if (
      !(await confirm({
        title: "Delete variation?",
        message: `"${v.title}" will be permanently removed.`,
        variant: "danger",
        confirmLabel: "Delete",
      }))
    ) {
      return;
    }
    setActionError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/variations/${v.id}`, { method: "DELETE" });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to delete the variation"));
    }
  }

  async function handleApprove() {
    if (!approveFor) return;
    if (!approveName.trim()) {
      setDialogError("Name is required to accept.");
      return;
    }
    setDialogSaving(true);
    setDialogError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/variations/${approveFor.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ name: approveName.trim() }),
      });
      setApproveFor(null);
      setApproveName("");
      refetch();
    } catch (e) {
      setDialogError(errorMessage(e, "Failed to approve the variation"));
    } finally {
      setDialogSaving(false);
    }
  }

  async function handleDecline() {
    if (!declineFor) return;
    setDialogSaving(true);
    setDialogError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/variations/${declineFor.id}/decline`, {
        method: "POST",
        body: JSON.stringify({
          name: declineName.trim() || undefined,
          reason: declineReason.trim() || undefined,
        }),
      });
      setDeclineFor(null);
      setDeclineName("");
      setDeclineReason("");
      refetch();
    } catch (e) {
      setDialogError(errorMessage(e, "Failed to decline the variation"));
    } finally {
      setDialogSaving(false);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError("Could not copy the link — select the URL and copy it manually.");
    }
  }

  function closeDialogs() {
    setApproveFor(null);
    setDeclineFor(null);
    setApproveName("");
    setDeclineName("");
    setDeclineReason("");
    setDialogError(null);
  }

  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900">Variations</h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            {variations.length}
          </span>
        </div>
        <Button size="sm" icon={<Plus className="size-4" />} onClick={openCreate}>
          Add variation
        </Button>
      </div>

      <div className="px-4 pt-3">
        {invoiceIssued && variations.length > 0 && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <FileWarning className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="leading-relaxed">
              This job already has an issued invoice. Approving a variation records the agreement and
              updates the quotation — it does not change the issued invoice.
            </p>
          </div>
        )}
        {actionError && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {actionError}
          </p>
        )}
        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>

      {sendResult && (
        <div className="mx-4 mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-800">Approval link created</p>
          <p className="mt-0.5 text-xs text-emerald-700">
            Send this to the customer — it stays valid for 30 days and can be revoked at any time.
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={sendResult.url}
              aria-label="Variation approval link"
              className="min-w-0 flex-1 rounded-lg border border-emerald-300 bg-white px-3 py-2.5 text-xs text-gray-700"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              size="md"
              variant="secondary"
              className="min-h-11"
              icon={<Copy className="size-4" />}
              onClick={() => void copyLink(sendResult.url)}
            >
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
          <Button size="md" className="mt-2 min-h-11" onClick={() => setSendResult(null)}>
            Done
          </Button>
        </div>
      )}

      {approveFor && (
        <div className="mx-4 mb-3 rounded-xl border border-emerald-200 bg-white p-4 ring-1 ring-emerald-200">
          <p className="text-sm font-semibold text-gray-900">
            Approve “{approveFor.title}”
          </p>
          <dl className="mt-2 space-y-1 text-sm text-gray-600">
            <div className="flex justify-between">
              <dt>Variation (net)</dt>
              <dd className="font-medium text-gray-900">
                {formatPenceAsGBP(approveFor.amountPence)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt>Total added (incl. VAT)</dt>
              <dd className="font-medium text-gray-900">
                {formatPenceAsGBP(approveFor.grandDeltaPence)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-gray-100 pt-1">
              <dt>Contract total after approval</dt>
              <dd className="font-semibold text-gray-900">
                {formatPenceAsGBP(approveFor.afterGrandTotalPence)}
              </dd>
            </div>
          </dl>
          {approveFor.invoiceIssued && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              The issued invoice for this job will not change.
            </p>
          )}
          {dialogError && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {dialogError}
            </p>
          )}
          <div className="mt-3">
            <Field label="Customer name" htmlFor="variation-approve-name" required>
              <Input
                id="variation-approve-name"
                value={approveName}
                onChange={(e) => setApproveName(e.target.value)}
                placeholder="Type the customer's full name"
                required
              />
            </Field>
            <p className="mt-1 text-xs text-slate-500">
              Typing their name records their agreement, adds the amount to the quotation and bumps
              the contract total.
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="md"
              className="min-h-11"
              icon={<Check className="size-4" />}
              loading={dialogSaving}
              onClick={() => void handleApprove()}
            >
              Approve &amp; add to quotation
            </Button>
            <Button size="md" variant="secondary" className="min-h-11" onClick={closeDialogs}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {declineFor && (
        <div className="mx-4 mb-3 rounded-xl border border-slate-200 bg-white p-4 ring-1 ring-slate-200">
          <p className="text-sm font-semibold text-gray-900">Decline “{declineFor.title}”</p>
          <p className="mt-0.5 text-xs text-slate-500">
            The quotation stays unchanged. The customer is notified if they used the share link.
          </p>
          {dialogError && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {dialogError}
            </p>
          )}
          <div className="mt-3 space-y-3">
            <Field label="Customer name" htmlFor="variation-decline-name" optional>
              <Input
                id="variation-decline-name"
                value={declineName}
                onChange={(e) => setDeclineName(e.target.value)}
                placeholder="Who declined? (optional)"
              />
            </Field>
            <Field label="Reason" htmlFor="variation-decline-reason" optional>
              <Textarea
                id="variation-decline-reason"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="Why was it declined? (optional)"
                rows={3}
              />
            </Field>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="md"
              variant="danger"
              className="min-h-11"
              icon={<X className="size-4" />}
              loading={dialogSaving}
              onClick={() => void handleDecline()}
            >
              Confirm decline
            </Button>
            <Button size="md" variant="secondary" className="min-h-11" onClick={closeDialogs}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {form && (
        <div className="mx-4 mb-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-semibold text-gray-900">
            {form.mode === "create" ? "New variation" : "Edit variation"}
          </p>
          {formError && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}
          <div className="mt-3 space-y-3">
            <Field label="Title" htmlFor="variation-title" required>
              <Input
                id="variation-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Add outdoor socket"
                required
              />
            </Field>
            <Field label="Description" htmlFor="variation-description" optional>
              <Textarea
                id="variation-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="What extra work does this cover?"
                rows={3}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Amount (net)" htmlFor="variation-amount" required>
                <MoneyInput
                  id="variation-amount"
                  valuePence={form.amountPence}
                  onChange={(pence) => setForm({ ...form, amountPence: pence })}
                  placeholder="0.00"
                  required
                />
              </Field>
              <Field label="Category" htmlFor="variation-category">
                <Select
                  id="variation-category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  <option value="">Automatic (Other)</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              VAT, markups and overheads follow this job&apos;s quotation settings — the amount you
              enter is the net charge.
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              size="md"
              className="min-h-11"
              loading={saving}
              onClick={() => void submitForm()}
            >
              {form.mode === "create" ? "Create variation" : "Save changes"}
            </Button>
            <Button size="md" variant="secondary" className="min-h-11" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div className="px-4 pb-4">
        {loading && variations.length === 0 ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : variations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center">
            <p className="text-sm text-slate-500">No variations yet.</p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-400">
              When a customer agrees to extra work on this job, raise a variation here. Their
              approval adds the agreed amount to the quotation.
            </p>
            <Button size="md" className="mt-4 min-h-11" icon={<Plus className="size-4" />} onClick={openCreate}>
              Add variation
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {variations.map((v) => (
              <div key={v.id} className="rounded-xl border border-slate-200 bg-white">
                <div className="flex items-start justify-between gap-3 px-4 pt-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 truncate text-sm font-medium text-slate-800">{v.title}</p>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                          variationStatusChipClasses(v.status),
                        )}
                      >
                        {VARIATION_STATUS_LABELS[v.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {CATEGORY_LABELS[v.category] ?? v.category}
                      {" · "}
                      {formatPenceAsGBP(v.amountPence)} net
                    </p>
                    {v.status === "SENT" && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Contract {formatPenceAsGBP(v.beforeGrandTotalPence)} →{" "}
                        {formatPenceAsGBP(v.afterGrandTotalPence)} if approved
                      </p>
                    )}
                    {v.status === "APPROVED" && (
                      <p className="mt-0.5 text-xs text-green-700">
                        Added to quotation
                        {v.revisionNumber !== null ? ` (rev ${v.revisionNumber})` : ""}
                        {v.acceptedByName ? ` · approved by ${v.acceptedByName}` : ""}
                      </p>
                    )}
                    {v.status === "DECLINED" && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {v.acceptedByName ? `Declined by ${v.acceptedByName}` : "Declined"}
                        {v.declineReason ? ` — ${v.declineReason}` : ""}
                      </p>
                    )}
                    {v.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">{v.description}</p>
                    )}
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-slate-900">
                    {formatPenceAsGBP(v.grandDeltaPence)}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 px-4 py-2.5">
                  {v.status === "DRAFT" && (
                    <>
                      <Button
                        size="md"
                        className="min-h-11"
                        icon={<Send className="size-4" />}
                        onClick={() => void handleSend(v)}
                      >
                        Send for approval
                      </Button>
                      <Button
                        size="md"
                        variant="secondary"
                        className="min-h-11"
                        icon={<Pencil className="size-4" />}
                        onClick={() => openEdit(v)}
                      >
                        Edit
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(v)}
                        className="ml-auto flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                        aria-label={`Delete variation ${v.title}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}

                  {v.status === "SENT" && (
                    <>
                      <Button
                        size="md"
                        className="min-h-11"
                        icon={<Check className="size-4" />}
                        onClick={() => {
                          closeDialogs();
                          setApproveFor(v);
                        }}
                      >
                        Record approval
                      </Button>
                      <Button
                        size="md"
                        variant="secondary"
                        className="min-h-11"
                        icon={<X className="size-4" />}
                        onClick={() => {
                          closeDialogs();
                          setDeclineFor(v);
                        }}
                      >
                        Record decline
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleRevoke(v)}
                        className="ml-auto flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                        aria-label={`Revoke approval link for ${v.title}`}
                      >
                        <RotateCcw className="size-4" />
                      </button>
                    </>
                  )}

                  {(v.status === "APPROVED" || v.status === "DECLINED") && (
                    <p className="py-1 text-xs text-slate-400">
                      {v.status === "APPROVED"
                        ? "This variation is part of the quotation and cannot be edited or deleted."
                        : "This variation was declined — no cost was added."}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
