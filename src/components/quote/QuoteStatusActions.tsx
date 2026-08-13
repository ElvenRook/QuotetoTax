"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send, CheckCircle2, XCircle, Archive, Clock, RotateCcw } from "lucide-react";
import type { QuoteDto } from "@/server/quotations";
import type { QuoteStatus } from "@prisma/client";
import { StatusBadge } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";

interface Props {
  quote: QuoteDto;
}

const ACTION_BY_STATUS: Partial<Record<QuoteStatus, Array<{ to: QuoteStatus; label: string; icon: typeof Send; variant: "primary" | "secondary" | "danger" }>>> = {
  DRAFT: [
    { to: "SENT", label: "Mark as sent", icon: Send, variant: "primary" },
    { to: "ACCEPTED", label: "Accept", icon: CheckCircle2, variant: "secondary" },
    { to: "REJECTED", label: "Reject", icon: XCircle, variant: "secondary" },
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
  ARCHIVED: [
    {
      to: "DRAFT",
      label: "Restore to draft",
      icon: RotateCcw,
      variant: "secondary",
    },
  ],
};

export function QuoteStatusActions({ quote }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actions = ACTION_BY_STATUS[quote.status] ?? [];

  async function change(to: QuoteStatus) {
    const confirmMsg =
      to === "ARCHIVED"
        ? "Archive this quotation? It will be hidden from the active list but kept on record."
        : to === "SENT"
          ? "Mark as sent? This records the issue date and starts its validity window."
          : null;
    if (confirmMsg && !window.confirm(confirmMsg)) return;

    setBusy(to);
    setError(null);
    try {
      const res = await fetch(`/api/quotations/${quote.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error ?? "Could not change status");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change status");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge status={quote.status} />
      {actions.map((a) => {
        const Icon = a.icon;
        return (
          <Button
            key={a.to}
            variant={a.variant}
            size="sm"
            loading={busy === a.to}
            loadingLabel={a.label}
            onClick={() => void change(a.to)}
            icon={<Icon className="size-4" aria-hidden />}
          >
            {a.label}
          </Button>
        );
      })}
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
