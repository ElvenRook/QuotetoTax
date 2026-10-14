"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

interface ReminderItem {
  id: string;
  invoiceId: string;
  status: string;
  nextSendAt: string;
  sentCount: number;
  maxReminders: number;
  invoiceNumber: string;
  invoiceTitle: string;
  grandTotalPence: number;
  dueAt: string | null;
  clientName: string | null;
  isOverdue: boolean;
}

export function UpcomingRemindersCard({ className }: { className?: string }) {
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void clientApi<{ reminders: ReminderItem[] }>("/api/dashboard/reminders")
      .then((d) => setReminders(d.reminders))
      .catch((e) => setError(errorMessage(e, "Failed to load reminders")));
  }, []);

  if (error || reminders.length === 0) return null;

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-center gap-2">
        <Bell className="size-4 text-amber-700 dark:text-amber-400" aria-hidden />
        <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Upcoming Payment Reminders</h2>
      </div>
      <div className="mt-3 divide-y divide-slate-100">
        {reminders.map((r) => (
          <Link
            key={r.id}
            href={`/invoices/${r.invoiceId}`}
            className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-slate-50 rounded-lg px-2 -mx-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {r.invoiceTitle || r.invoiceNumber}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {r.clientName ?? "No client"} · {formatPenceAsGBP(r.grandTotalPence)}
              </p>
            </div>
            <div className="text-right shrink-0">
              {r.isOverdue ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                  <AlertTriangle className="size-3" aria-hidden />
                  Overdue
                </span>
              ) : (
                <span className="text-xs text-slate-500 dark:text-zinc-400">
                  Next: {formatDate(r.nextSendAt)}
                </span>
              )}
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {r.sentCount}/{r.maxReminders} sent
              </p>
            </div>
          </Link>
        ))}
      </div>
    </Card>
  );
}
