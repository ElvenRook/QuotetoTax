import type { HTMLAttributes, ReactNode } from "react";
import type { QuoteStatus, EmailStatus, InvoiceStatus } from "@prisma/client";
import { cn } from "@/lib/cn";

export function Card({ className, children, hoverable, ...rest }: HTMLAttributes<HTMLDivElement> & { hoverable?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow",
        hoverable && "hover:border-slate-300 hover:shadow-md",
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
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
            {icon}
          </div>
        ) : null}
        <div>
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
          {description ? <p className="mt-1 text-sm text-slate-500">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

const statusStyles: Record<QuoteStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-blue-50 text-blue-700 border-blue-200",
  ACCEPTED: "bg-green-50 text-green-700 border-green-200",
  REJECTED: "bg-red-50 text-red-700 border-red-200",
  EXPIRED: "bg-amber-50 text-amber-700 border-amber-200",
  ARCHIVED: "bg-slate-100 text-slate-500 border-slate-200",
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
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-blue-50 text-blue-700 border-blue-200",
  PARTIAL: "bg-violet-50 text-violet-700 border-violet-200",
  PAID: "bg-green-50 text-green-700 border-green-200",
  OVERDUE: "bg-red-600 text-white border-red-700",
  VOID: "bg-slate-100 text-slate-500 border-slate-200",
  ISSUED: "bg-emerald-50 text-emerald-700 border-emerald-200",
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
  PENDING: "bg-slate-100 text-slate-600",
  SENDING: "bg-blue-50 text-blue-600",
  SENT: "bg-blue-50 text-blue-700",
  DELIVERED: "bg-green-50 text-green-700",
  OPENED: "bg-green-50 text-green-700",
  BOUNCED: "bg-red-50 text-red-700",
  FAILED: "bg-red-50 text-red-700",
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
    <span role="status" aria-label="Loading" className={cn("inline-block size-5 animate-spin rounded-full border-2 border-slate-300 border-t-primary-700", className)} />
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
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
      {icon ? (
        <div className="flex size-12 items-center justify-center rounded-full bg-white text-slate-400 shadow-sm [&>svg]:size-6">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-semibold text-slate-800">{title}</h3>
      {description ? <p className="max-w-md text-sm text-slate-500">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}