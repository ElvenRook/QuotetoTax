"use client";

import { useState } from "react";
import { Activity, Send } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Textarea } from "@/components/ui/inputs";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { clientApi, errorMessage } from "@/lib/client-api";
import { ACTIVITY_TYPE_LABELS, type JobActivityItem } from "@/components/jobs/job-pm-ui";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) +
    " · " +
    d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function metaSummary(item: JobActivityItem): string | null {
  const m = item.metadata;
  if (!m) return null;
  if (item.type === "JOB_STATUS_CHANGED") {
    return `${String(m.from ?? "")} → ${String(m.to ?? "")}`;
  }
  if (item.type === "COST_ADDED" && typeof m.description === "string") {
    return m.description;
  }
  if (typeof m.title === "string") {
    return m.title;
  }
  return null;
}

export function JobActivityFeed({ jobId }: { jobId: string }) {
  const { data, loading, error, refetch } = useAsyncData(
    async (signal) => {
      const body = await clientApi<{ activity: JobActivityItem[] }>(`/api/jobs/${jobId}/activity?limit=50`, { signal });
      return body?.activity ?? [];
    },
    [jobId],
    { errorFallback: "Failed to load activity" },
  );
  useRefreshOnFocus(refetch, { pollMs: 30_000 });

  const [note, setNote] = useState("");
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setPosting(true);
    setPostError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/activity`, {
        method: "POST",
        body: JSON.stringify({ body: note.trim() }),
      });
      setNote("");
      refetch();
    } catch (err) {
      setPostError(errorMessage(err, "Failed to post note"));
    } finally {
      setPosting(false);
    }
  }

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-zinc-100">
        <Activity className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
        Activity
      </h2>

      <form onSubmit={(e) => void handlePost(e)} className="mt-3">
        <Field label="Add a note" htmlFor="job-note">
          <Textarea
            id="job-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Site visit notes, blockers, decisions…"
          />
        </Field>
        {postError && <p role="alert" className="mt-1 text-sm text-red-700">{postError}</p>}
        <div className="mt-2 flex justify-end">
          <Button type="submit" size="sm" icon={<Send className="size-4" />} loading={posting} loadingLabel="Posting…" disabled={!note.trim()}>
            Post note
          </Button>
        </div>
      </form>

      {loading && !data && (
        <div className="flex justify-center py-6"><Spinner /></div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {!loading && !error && (data?.length ?? 0) === 0 && (
        <p className="mt-4 text-center text-sm text-slate-500 dark:text-zinc-400">
          No activity yet. Notes and changes will show up here.
        </p>
      )}

      {(data?.length ?? 0) > 0 && (
        <ul className="mt-3 space-y-3">
          {data!.map((item) => (
            <li key={item.id} className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                <span className="font-medium text-slate-700 dark:text-zinc-300">
                  {item.actorName ?? "Someone"}
                </span>
                {" · "}
                {ACTIVITY_TYPE_LABELS[item.type] ?? item.type}
                {" · "}
                {formatWhen(item.createdAt)}
              </p>
              {item.body && (
                <p className="mt-0.5 text-sm whitespace-pre-wrap text-slate-800 dark:text-zinc-200">{item.body}</p>
              )}
              {!item.body && metaSummary(item) && (
                <p className="mt-0.5 text-sm text-slate-700 dark:text-zinc-300">{metaSummary(item)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
