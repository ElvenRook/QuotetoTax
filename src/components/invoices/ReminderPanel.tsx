"use client";

import { useEffect, useState } from "react";
import { Clock, Bell, XCircle } from "lucide-react";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatDate } from "@/lib/format";

interface Reminder {
  id: string;
  status: string;
  nextSendAt: string;
  sentCount: number;
  maxReminders: number;
}

export function ReminderBadge({ invoiceId }: { invoiceId: string }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);

  useEffect(() => {
    void clientApi<{ reminders: Reminder[] }>(`/api/invoices/${invoiceId}/reminders`)
      .then((d) => setReminders(d.reminders))
      .catch(() => {});
  }, [invoiceId]);

  const active = reminders.find((r) => r.status === "ACTIVE");
  if (!active) return null;

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
      <Bell className="size-3" aria-hidden />
      Chaser {active.sentCount}/{active.maxReminders} · next {formatDate(active.nextSendAt)}
    </span>
  );
}

export function ReminderHistory({ invoiceId }: { invoiceId: string }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const d = await clientApi<{ reminders: Reminder[] }>(`/api/invoices/${invoiceId}/reminders`);
        if (cancelled) return;
        setReminders(d.reminders);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load reminders"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [invoiceId]);

  const handleCancel = async (reminderId: string) => {
    try {
      await clientApi(`/api/invoices/${invoiceId}/reminders/${reminderId}`, { method: "DELETE" });
      setReminders((prev) => prev.map((r) => (r.id === reminderId ? { ...r, status: "CANCELLED" } : r)));
    } catch (e) {
      setError(errorMessage(e, "Failed to cancel reminder"));
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400">
          <Clock className="size-4 animate-spin" aria-hidden />
          Loading reminders…
        </div>
      </div>
    );
  }

  const activeReminders = reminders.filter((r) => r.status === "ACTIVE");
  const completedReminders = reminders.filter((r) => r.status !== "ACTIVE");

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Payment Reminders</h3>

      {error ? (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      {reminders.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">No reminders scheduled for this invoice.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {activeReminders.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-800">
                  Active · {r.sentCount}/{r.maxReminders} sent
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Next chaser: {formatDate(r.nextSendAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCancel(r.id)}
                className="flex size-8 shrink-0 items-center justify-center rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-100 hover:text-amber-800"
                aria-label="Cancel reminder"
              >
                <XCircle className="size-4" aria-hidden />
              </button>
            </div>
          ))}

          {completedReminders.map((r) => (
            <div key={r.id} className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-xs text-slate-600">
                {r.status === "COMPLETED" ? "Completed" : "Cancelled"} · {r.sentCount}/{r.maxReminders} sent
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
