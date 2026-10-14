"use client";

import { useState, useEffect, useCallback } from "react";
import { Check } from "lucide-react";
import { clientApi, errorMessage } from "@/lib/client-api";
import { Button } from "@/components/ui/Button";

const NOTIFICATION_LABELS: Record<string, string> = {
  "quotation.assigned": "Quotation assigned to you",
  "quotation.status_changed": "Quotation status changed",
  "invoice.assigned": "Invoice assigned to you",
  "invoice.sent": "Invoice sent",
  "invoice.overdue": "Invoice overdue",
  "calendar.assigned": "Calendar event assigned to you",
  "calendar.status_changed": "Calendar event status changed",
  "team.invite": "Team invitation",
  "team.joined": "Team member joined",
};

export function NotificationPreferences() {
  const [disabled, setDisabled] = useState<string[]>([]);
  const [allTypes, setAllTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    clientApi<{ disabled: string[]; allTypes: string[] }>("/api/notifications/preferences")
      .then((data) => {
        setDisabled(data.disabled);
        setAllTypes(data.allTypes);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e, "Failed to load preferences")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  function toggle(type: string) {
    setSaved(false);
    setDisabled((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type],
    );
  }

  async function save() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await clientApi("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabled }),
      });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, "Could not save preferences"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Notification Preferences</h3>
        <p className="text-sm text-slate-500 dark:text-zinc-400">Loading…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Notification Preferences</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Choose which notifications you receive. All notifications are enabled by default.
        </p>
      </div>

      <div className="space-y-2">
        {allTypes.map((type) => {
          const enabled = !disabled.includes(type);
          return (
            <label
              key={type}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800/50"
            >
              <input
                type="checkbox"
                checked={enabled}
                onChange={() => toggle(type)}
                className="size-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500 dark:border-zinc-600"
              />
              <span className="text-sm text-slate-700 dark:text-zinc-300">
                {NOTIFICATION_LABELS[type] ?? type}
              </span>
            </label>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {saved && (
        <p className="flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
          <Check className="size-4" aria-hidden /> Preferences saved.
        </p>
      )}

      <Button onClick={save} loading={saving} loadingLabel="Saving…" size="sm">
        Save preferences
      </Button>
    </div>
  );
}
