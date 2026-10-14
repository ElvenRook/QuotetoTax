import type { HTMLAttributes, ReactNode } from "react";
import type { QuoteStatus, EmailStatus, InvoiceStatus } from "@prisma/client";
import { cn } from "@/lib/cn";

export function Card({ className, children, hoverable, ...rest }: HTMLAttributes<HTMLDivElement> & { hoverable?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow dark:border-zinc-800 dark:bg-zinc-900",
        hoverable && "hover:border-slate-300 hover:shadow-md dark:hover:border-zinc-700",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  icon,
  actions,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 print-hidden">
      <div className="flex items-start gap-3">
        {icon ? (
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
            {icon}
          </div>
        ) : null}
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-zinc-100 sm:text-2xl">{title}</h1>
          {description ? <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

const statusStyles: Record<QuoteStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  SENT: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800",
  ACCEPTED: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800",
  REJECTED: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-400 dark:border-red-800",
  EXPIRED: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-400 dark:border-amber-800",
  ARCHIVED: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700",
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
  ARCHIVED: "Archived",
};

export function StatusBadge({ status }: { status: QuoteStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        statusStyles[status],
      )}
    >
      {QUOTE_STATUS_LABELS[status]}
    </span>
  );
}

const invoiceStatusStyles: Record<InvoiceStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  SENT: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800",
  PARTIAL: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-400 dark:border-violet-800",
  PAID: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800",
  OVERDUE: "bg-red-600 text-white border-red-700 dark:bg-red-700 dark:text-red-100 dark:border-red-600",
  VOID: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700",
  ISSUED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  DRAFT: "Draft",
  SENT: "Sent",
  PARTIAL: "Part paid",
  PAID: "Paid",
  OVERDUE: "OVERDUE",
  VOID: "Void",
  ISSUED: "Issued",
};

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        invoiceStatusStyles[status],
      )}
    >
      {INVOICE_STATUS_LABELS[status]}
    </span>
  );
}

const emailStatusStyles: Record<EmailStatus, string> = {
  PENDING: "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400",
  SENDING: "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400",
  SENT: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400",
  DELIVERED: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400",
  OPENED: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400",
  BOUNCED: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400",
  FAILED: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400",
};

export const EMAIL_STATUS_LABELS: Record<EmailStatus, string> = {
  PENDING: "Pending",
  SENDING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  OPENED: "Opened",
  BOUNCED: "Bounced",
  FAILED: "Failed",
};

export function EmailStateBadge({ status }: { status: EmailStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        emailStatusStyles[status],
      )}
    >
      {EMAIL_STATUS_LABELS[status]}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span role="status" aria-label="Loading" className={cn("inline-block size-5 animate-spin rounded-full border-2 border-slate-300 border-t-primary-700 dark:border-zinc-600 dark:border-t-primary-400", className)} />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
      {icon ? (
        <div className="flex size-12 items-center justify-center rounded-full bg-white text-text-muted shadow-sm dark:bg-zinc-800 dark:text-zinc-400 [&>svg]:size-6">
          {icon}
        </div>
      ) : null}
      <h2 className="text-base font-semibold text-slate-800 dark:text-zinc-200">{title}</h2>
      {description ? <p className="max-w-md text-sm text-slate-500 dark:text-zinc-400">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

type UserRef = { id: string; name: string; email?: string } | null;

function fmtShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function UserAttribution({
  createdBy,
  updatedBy,
  createdAt,
  updatedAt,
}: {
  createdBy: UserRef;
  updatedBy: UserRef;
  createdAt: string;
  updatedAt: string;
}) {
  const createdName = createdBy?.name || createdBy?.email || "Unknown";
  const updatedName = updatedBy?.name || "Unknown";
  const showUpdated = updatedBy && updatedBy.id !== createdBy?.id && updatedAt !== createdAt;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
      <span>
        Created by <span className="font-medium text-slate-700 dark:text-zinc-300">{createdName}</span>
        {" · "}
        {fmtShortDate(createdAt)}
      </span>
      {showUpdated ? (
        <span>
          Last edited by <span className="font-medium text-slate-700 dark:text-zinc-300">{updatedName}</span>
          {" · "}
          {fmtShortDate(updatedAt)}
        </span>
      ) : null}
    </div>
  );
}