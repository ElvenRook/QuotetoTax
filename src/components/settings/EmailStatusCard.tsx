"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MailCheck, MailX, Settings2 } from "lucide-react";

import { Card } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";

interface EmailStatus {
  configured: boolean;
  source: "business" | "environment" | "none";
  provider: string;
  from: string;
  fromName: string;
}

/**
 * Compact email status shown under Terms & email. The account itself is
 * managed on /settings/email — this card only reports it and links there.
 */
export function EmailStatusCard({ businessEmail }: { businessEmail?: string }) {
  const [status, setStatus] = useState<EmailStatus | null>(null);

  useEffect(() => {
    void clientApi<{ status: EmailStatus }>("/api/settings/email-status")
      .then((data) => setStatus(data.status))
      .catch(() => setStatus({ configured: false, source: "none", provider: "", from: "", fromName: "" }));
  }, []);

  const configured = Boolean(status?.configured);
  const from = status?.from || businessEmail || "";

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={
              configured
                ? "flex size-10 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400"
                : "flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
            }
          >
            {configured ? <MailCheck className="size-5" aria-hidden /> : <MailX className="size-5" aria-hidden />}
          </div>
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
              {status === null ? "Checking email…" : configured ? "Email is ready" : "Email is not set up yet"}
            </p>
            <p className="mt-0.5 text-sm text-text-muted">
              {configured
                ? status?.source === "environment"
                  ? "Using the email server configured on this computer."
                  : `Sending as ${from}${status?.fromName ? ` (${status.fromName})` : ""}.`
                : "Connect your business email so quotations and invoices can be sent."}
            </p>
          </div>
        </div>
        <Link
          href="/settings/email"
          className="inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-primary-700 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/30"
        >
          <Settings2 className="size-4" aria-hidden /> Manage email settings
        </Link>
      </div>
    </Card>
  );
}
