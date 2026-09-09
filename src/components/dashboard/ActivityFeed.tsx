"use client";

import { FileText, ReceiptText, CalendarDays, Users, Settings, CreditCard, LogOut, UserPlus } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/display";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi } from "@/lib/client-api";

interface AuditEvent {
  id: string;
  action: string;
  userName: string;
  resourceType: string | null;
  resourceName: string | null;
  resourceTitle: string | null;
  createdAt: string;
}

const ACTION_ICONS: Record<string, typeof FileText> = {
  "quotation.": FileText,
  "invoice.": ReceiptText,
  "calendar.": CalendarDays,
  "client.": Users,
  "settings.": Settings,
  "auth.": LogOut,
  "team.": UserPlus,
  "credit-note.": CreditCard,
};

function iconForAction(action: string): typeof FileText {
  for (const [prefix, Icon] of Object.entries(ACTION_ICONS)) {
    if (action.startsWith(prefix)) return Icon;
  }
  return FileText;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const ACTION_LABELS: Record<string, string> = {
  "quotation.create": "created a quotation",
  "quotation.update": "updated a quotation",
  "quotation.status_changed": "changed quotation status",
  "invoice.create": "created an invoice",
  "invoice.send": "sent an invoice",
  "invoice.status_changed": "changed invoice status",
  "invoice.payment_recorded": "recorded a payment",
  "calendar.event.create": "created a calendar event",
  "calendar.event.update": "updated a calendar event",
  "client.create": "added a client",
  "client.update": "updated a client",
  "settings.update": "changed settings",
  "team.member invite": "invited a team member",
  "bank-import.create": "imported bank transactions",
  "bank-import.match": "matched a bank transaction",
};

function actionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const parts = action.split(".");
  if (parts.length >= 2) {
    return `${parts[0]} ${parts.slice(1).join(" ")}`;
  }
  return action;
}

export function ActivityFeed() {
  const { data } = useAsyncData<{ items: AuditEvent[] }>(
    (signal) => clientApi<{ items: AuditEvent[] }>("/api/audit?limit=15", { signal }),
    [],
  );

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Recent Activity</h3>
      </div>
      <div>
        {!data ? (
          <div className="px-4 py-6 text-center text-sm text-slate-400">Loading…</div>
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" />}
            title="No activity yet"
            description="Team actions will appear here."
          />
        ) : (
          <ul className="divide-y divide-slate-50 dark:divide-zinc-800">
            {data.items.map((item) => {
              const Icon = iconForAction(item.action);
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800">
                    <Icon className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-700 dark:text-zinc-300">
                      <span className="font-medium text-slate-900 dark:text-zinc-100">{item.userName}</span>
                      {" "}
                      <span className="text-slate-500 dark:text-zinc-400">{actionLabel(item.action)}</span>
                      {item.resourceTitle ? (
                        <span className="text-slate-500 dark:text-zinc-400"> — {item.resourceTitle}</span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400 dark:text-zinc-500">{fmtTime(item.createdAt)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
