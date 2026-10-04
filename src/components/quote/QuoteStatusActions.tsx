"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Send, CheckCircle2, XCircle, Archive, Clock, Copy, Briefcase, Mail, RefreshCw } from "lucide-react";
import type { QuoteDto } from "@/server/quotations";
import type { QuoteStatus } from "@prisma/client";
import { StatusBadge } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { ButtonTooltip } from "@/components/ui/Tooltip";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useToast } from "@/lib/use-toast";

interface Props {
  quote: QuoteDto;
}

const ACTION_BY_STATUS: Partial<Record<QuoteStatus, Array<{ to: QuoteStatus; label: string; icon: typeof Send; variant: "primary" | "secondary" | "danger" }>>> = {
  DRAFT: [
    { to: "SENT", label: "Mark as sent", icon: Send, variant: "primary" },
    { to: "ACCEPTED", label: "Accepted", icon: CheckCircle2, variant: "secondary" },
    { to: "REJECTED", label: "Rejected", icon: XCircle, variant: "secondary" },
    { to: "ARCHIVED", label: "Archive", icon: Archive, variant: "secondary" },
  ],
  SENT: [
    { to: "ACCEPTED", label: "Mark accepted", icon: CheckCircle2, variant: "primary" },
    { to: "REJECTED", label: "Mark rejected", icon: XCircle, variant: "secondary" },
    { to: "EXPIRED", label: "Mark expired", icon: Clock, variant: "secondary" },
    { to: "ARCHIVED", label: "Archive", icon: Archive, variant: "secondary" },
  ],
  ACCEPTED: [{ to: "ARCHIVED", label: "Archive", icon: Archive, variant: "secondary" }],
  REJECTED: [{ to: "ARCHIVED", label: "Archive", icon: Archive, variant: "secondary" }],
  EXPIRED: [{ to: "ARCHIVED", label: "Archive", icon: Archive, variant: "secondary" }],
  ARCHIVED: [],
};

export function QuoteStatusActions({ quote }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [requoting, setRequoting] = useState(false);
  const [creatingJob, setCreatingJob] = useState(false);
  const [followingUp, setFollowingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followUpSchedule, setFollowUpSchedule] = useState<{ nextSendAt: string; sentCount: number; maxReminders: number } | null>(null);

  const actions = ACTION_BY_STATUS[quote.status] ?? [];
  const needsStartDate = !quote.startDate;

  // Surface the automated follow-up schedule while the quote is SENT.
  // (Render gating on quote.status below means no state reset is needed when
  // the quote leaves SENT — SENT is a one-way transition.)
  useEffect(() => {
    if (quote.status !== "SENT") return;
    let cancelled = false;
    clientApi<{ reminders: Array<{ status: string; nextSendAt: string; sentCount: number; maxReminders: number }> }>(
      `/api/quotations/${quote.id}/reminders`,
    )
      .then((data) => {
        if (cancelled) return;
        const active = data.reminders.find((r) => r.status === "ACTIVE");
        setFollowUpSchedule(active ?? null);
      })
      .catch(() => {
        // schedule visibility is best-effort
      });
    return () => {
      cancelled = true;
    };
  }, [quote.id, quote.status]);

  async function change(to: QuoteStatus) {
    const confirmMsg =
      to === "ARCHIVED"
        ? "Archive this quotation? It will be hidden from the active list but kept on record."
        : to === "SENT"
          ? "Mark as sent? This records the issue date and starts its validity window."
          : null;
    if (confirmMsg && !await confirm({
      title: to === "ARCHIVED" ? "Archive quotation?" : "Mark as sent?",
      message: confirmMsg,
      variant: to === "ARCHIVED" ? "danger" : "default",
      confirmLabel: to === "ARCHIVED" ? "Archive" : "Send",
    })) return;

    setBusy(to);
    setError(null);
    try {
      await clientApi(`/api/quotations/${quote.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to }),
      });
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "Could not change status"));
    } finally {
      setBusy(null);
    }
  }

  async function duplicate() {
    if (!await confirm({ title: "Duplicate quotation?", message: "Duplicate this archived quotation? It creates a fresh draft with the same content.", confirmLabel: "Duplicate" })) return;
    setDuplicating(true);
    setError(null);
    try {
      const data = await clientApi<{ quote: QuoteDto }>(`/api/quotations/${quote.id}/duplicate`, { method: "POST" });
      router.push(`/quotations/${data.quote.id}`);
    } catch (e) {
      setError(errorMessage(e, "Could not duplicate the quotation"));
    } finally {
      setDuplicating(false);
    }
  }

  async function requote() {
    const msg = quote.status === "EXPIRED"
      ? "Create a re-quote? A new draft will be created with the same content, linked to this expired quotation."
      : "Create a re-quote? A new draft will be created with the same content, linked to this rejected quotation.";
    if (!await confirm({ title: "Create re-quote?", message: msg, confirmLabel: "Create" })) return;
    setRequoting(true);
    setError(null);
    try {
      const data = await clientApi<{ quote: QuoteDto }>(`/api/quotations/${quote.id}/requote`, { method: "POST" });
      router.push(`/quotations/${data.quote.id}`);
    } catch (e) {
      setError(errorMessage(e, "Could not create re-quote"));
    } finally {
      setRequoting(false);
    }
  }

  async function createJob() {
    if (!await confirm({ title: "Create job from quotation?", message: "Create a job from this accepted quotation? Line items will be copied as initial costs.", confirmLabel: "Create" })) return;
    setCreatingJob(true);
    setError(null);
    try {
      const data = await clientApi<{ job: { id: string } }>(`/api/quotations/${quote.id}/accept-to-job`, { method: "POST" });
      router.push(`/jobs/${data.job.id}`);
    } catch (e) {
      setError(errorMessage(e, "Could not create job"));
    } finally {
      setCreatingJob(false);
    }
  }

  async function followUp() {
    setFollowingUp(true);
    setError(null);
    try {
      await clientApi(`/api/quotations/${quote.id}/follow-up`, { method: "POST" });
      setError(null);
      toast.success("Follow-up email sent successfully.");
    } catch (e) {
      setError(errorMessage(e, "Could not send follow-up"));
    } finally {
      setFollowingUp(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge status={quote.status} />
      {actions.map((a) => {
        const Icon = a.icon;
        const blockedByAi = a.to === "SENT" && Boolean(quote.aiWarningsJson);
        return (
          <Button
            key={a.to}
            variant={a.variant}
            size="md"
            loading={busy === a.to}
            loadingLabel={a.label}
            onClick={() => void change(a.to)}
            disabled={blockedByAi}
            icon={<Icon className="size-4" aria-hidden />}
          >
            {a.label}
          </Button>
        );
      })}
      {quote.status === "ACCEPTED" ? (
        needsStartDate ? (
          <ButtonTooltip label="An estimated start date in Details is required before you can accept this quotation to a job.">
            <Button
              variant="primary"
              size="md"
              disabled
              icon={<Briefcase className="size-4" aria-hidden />}
            >
              Accept to job
            </Button>
          </ButtonTooltip>
        ) : (
          <Button
            variant="primary"
            size="md"
            loading={creatingJob}
            loadingLabel="Creating job."
            onClick={() => void createJob()}
            icon={<Briefcase className="size-4" aria-hidden />}
          >
            Accept to job
          </Button>
        )
      ) : null}
      {quote.status === "SENT" ? (
        <Button
          variant="secondary"
          size="md"
          loading={followingUp}
          loadingLabel="Sending…"
          onClick={() => void followUp()}
          icon={<Mail className="size-4" aria-hidden />}
        >
          Send follow-up
        </Button>
      ) : null}
      {quote.status === "SENT" && followUpSchedule ? (
        <p className="w-full text-xs text-slate-500" data-testid="followup-schedule-note">
          Automatic follow-up {followUpSchedule.sentCount}/{followUpSchedule.maxReminders} scheduled for{" "}
          {new Date(followUpSchedule.nextSendAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.
        </p>
      ) : null}
      {quote.aiWarningsJson ? (
        <p role="status" className="w-full rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700" data-testid="ai-pending-note">
          AI-drafted content needs your review before this quotation can be sent.
        </p>
      ) : null}
      {quote.status === "ARCHIVED" ? (
        <>
          <Button
            variant="secondary"
            size="md"
            loading={duplicating}
            loadingLabel="Duplicating…"
            onClick={() => void duplicate()}
            icon={<Copy className="size-4" aria-hidden />}
          >
            Duplicate quotation
          </Button>
          <p className="w-full text-xs text-slate-500">
            Archived quotations are kept on record — duplicate to start a fresh draft with the same content.
          </p>
        </>
      ) : null}
      {quote.status === "REJECTED" || quote.status === "EXPIRED" ? (
        <>
          <Button
            variant="primary"
            size="md"
            loading={requoting}
            loadingLabel="Creating re-quote…"
            onClick={() => void requote()}
            icon={<RefreshCw className="size-4" aria-hidden />}
          >
            Re-quote
          </Button>
          <p className="w-full text-xs text-slate-500">
            {quote.status === "REJECTED"
              ? "Create a new draft linked to this rejected quotation — adjust price, description, or both."
              : "Create a new draft linked to this expired quotation — adjust price, description, or both, and resend."}
          </p>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="w-full rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {quote.status === "DRAFT" && quote.sentAt ? (
        <p className="w-full text-xs text-slate-400">Previously sent — changing status records a new timestamp.</p>
      ) : null}
    </div>
  );
}
