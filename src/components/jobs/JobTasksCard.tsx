"use client";

import { useMemo, useState } from "react";
import { Check, Plus, Trash2, ListTodo, ClipboardList, Sparkles, ChevronDown } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/inputs";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { authClient } from "@/lib/auth-client";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { groupTasksByChecklist } from "@/lib/job-pm";
import {
  type JobTask,
  type JobTaskPriority,
  Chip,
  formatDueDate,
  isOverdue,
  priorityChipClasses,
} from "@/components/jobs/job-pm-ui";
import {
  ChecklistDraftDialog,
  type ChecklistDraft,
} from "@/components/jobs/ChecklistDraftDialog";

const PRIORITY_OPTIONS: Array<{ value: JobTaskPriority; label: string }> = [
  { value: "LOW", label: "Low" },
  { value: "NORMAL", label: "Normal" },
  { value: "HIGH", label: "High" },
];

interface MemberLite {
  userId: string;
  user?: { name?: string | null } | null;
}

interface ChecklistPicker {
  templates: Array<{ id: string; name: string; tradeType: string | null; itemCount: number }>;
  tradeType: string | null;
  lineItemCount: number;
}

export function JobTasksCard({ jobId, quotationId }: { jobId: string; quotationId?: string | null }) {
  const confirm = useConfirm();
  const { data, loading, error, refetch } = useAsyncData(
    async (signal) => {
      const body = await clientApi<{ tasks: JobTask[] }>(`/api/jobs/${jobId}/tasks`, { signal });
      return body?.tasks ?? [];
    },
    [jobId],
    { errorFallback: "Failed to load tasks" },
  );
  useRefreshOnFocus(refetch, { pollMs: 30_000 });

  const tasks = useMemo(() => data ?? [], [data]);
  const groups = useMemo(() => groupTasksByChecklist(tasks), [tasks]);
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "DONE").length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<JobTaskPriority>("NORMAL");
  const [dueAt, setDueAt] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [showChecklistPanel, setShowChecklistPanel] = useState(false);
  const [picker, setPicker] = useState<ChecklistPicker | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [spawning, setSpawning] = useState(false);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<ChecklistDraft | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [members, setMembers] = useState<Array<{ userId: string; name: string }>>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);

  async function ensureMembers() {
    if (membersLoaded) return;
    try {
      const res = await authClient.organization.listMembers();
      if (!res.error) {
        const payload = res.data as unknown as { members: MemberLite[] };
        setMembers(
          (payload.members ?? []).map((m) => ({
            userId: m.userId,
            name: m.user?.name || m.userId,
          })),
        );
        setMembersLoaded(true);
      }
    } catch {
      /* dropdown stays empty — assignee optional */
    }
  }

  async function ensurePicker() {
    if (picker || pickerLoading) return;
    setPickerLoading(true);
    try {
      const res = await clientApi<ChecklistPicker>(`/api/jobs/${jobId}/checklists`);
      setPicker(res);
    } catch {
      setChecklistError("Failed to load checklist templates");
    } finally {
      setPickerLoading(false);
    }
  }

  async function toggleChecklistPanel() {
    const next = !showChecklistPanel;
    setShowChecklistPanel(next);
    setChecklistError(null);
    if (next) await ensurePicker();
  }

  async function spawnFromTemplate(templateId: string, name: string) {
    setSpawning(true);
    setChecklistError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/checklists`, {
        method: "POST",
        body: JSON.stringify({ name, templateId }),
      });
      setShowChecklistPanel(false);
      refetch();
    } catch (err) {
      setChecklistError(errorMessage(err, "Failed to add checklist"));
    } finally {
      setSpawning(false);
    }
  }

  async function spawnFromLineItems() {
    setSpawning(true);
    setChecklistError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/checklists/from-line-items`, { method: "POST" });
      setShowChecklistPanel(false);
      refetch();
    } catch (err) {
      setChecklistError(errorMessage(err, "Failed to spawn checklist from quote scope"));
    } finally {
      setSpawning(false);
    }
  }

  async function draftWithAi() {
    if (!quotationId) return;
    setAiLoading(true);
    setChecklistError(null);
    try {
      const res = await clientApi<{ output?: ChecklistDraft }>("/api/ai", {
        method: "POST",
        body: JSON.stringify({ action: "generateChecklist", quotationId }),
      });
      const draft = res?.output;
      if (!draft?.items?.length) {
        setChecklistError("The AI draft came back empty — try again or add a template.");
        return;
      }
      setAiDraft(draft);
      setShowChecklistPanel(false);
    } catch (err) {
      setChecklistError(errorMessage(err, "Failed to draft checklist with AI"));
    } finally {
      setAiLoading(false);
    }
  }

  async function spawnAiDraft(name: string, items: Array<{ title: string }>) {
    setSpawning(true);
    setChecklistError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/checklists`, {
        method: "POST",
        body: JSON.stringify({ name, items }),
      });
      setAiDraft(null);
      refetch();
    } catch (err) {
      setChecklistError(errorMessage(err, "Failed to add checklist"));
    } finally {
      setSpawning(false);
    }
  }

  async function deleteChecklist(groupName: string, groupTaskIds: string[]) {
    if (
      !(await confirm({
        title: "Delete checklist?",
        message: `Delete "${groupName}" and its ${groupTaskIds.length} task${groupTaskIds.length === 1 ? "" : "s"}?`,
        variant: "danger",
        confirmLabel: "Delete",
      }))
    )
      return;
    try {
      await clientApi(`/api/jobs/${jobId}/tasks/batch-delete`, {
        method: "POST",
        body: JSON.stringify({ taskIds: groupTaskIds }),
      });
      refetch();
    } catch {
      /* error surfaces on next load */
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setFormError("Title is required");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await clientApi(`/api/jobs/${jobId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          priority,
          dueAt: dueAt ? new Date(`${dueAt}T12:00:00`).toISOString() : undefined,
          assigneeId: assigneeId || undefined,
        }),
      });
      setTitle("");
      setPriority("NORMAL");
      setDueAt("");
      setAssigneeId("");
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(errorMessage(err, "Failed to add task"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleTask(task: JobTask) {
    const next = task.status === "DONE" ? "OPEN" : "DONE";
    try {
      await clientApi(`/api/jobs/${jobId}/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      refetch();
    } catch {
      /* error surfaces on next load */
    }
  }

  async function handleDelete(task: JobTask) {
    if (!(await confirm({ title: "Delete task?", message: `Delete "${task.title}"?`, variant: "danger", confirmLabel: "Delete" }))) return;
    try {
      await clientApi(`/api/jobs/${jobId}/tasks/${task.id}`, { method: "DELETE" });
      refetch();
    } catch {
      /* error surfaces on next load */
    }
  }

  function renderTaskRow(task: JobTask) {
    const overdue = isOverdue(task);
    return (
      <li key={task.id} className="flex items-start gap-2 py-2">
        <button
          type="button"
          onClick={() => void toggleTask(task)}
          aria-label={task.status === "DONE" ? `Reopen ${task.title}` : `Complete ${task.title}`}
          aria-pressed={task.status === "DONE"}
          className={cn(
            "mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors",
            task.status === "DONE"
              ? "bg-green-50 text-green-600 hover:bg-green-100"
              : "text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-zinc-500 dark:hover:bg-zinc-800",
          )}
        >
          <Check className={cn("size-4", task.status === "DONE" && "stroke-[3]")} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", task.status === "DONE" ? "text-slate-400 line-through dark:text-zinc-500" : "text-slate-800 dark:text-zinc-200")}>
            {task.title}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
            <Chip label={task.priority} className={priorityChipClasses(task.priority)} />
            {task.dueAt && (
              <span className={cn(overdue && "font-medium text-red-600")}>
                Due {formatDueDate(task.dueAt)}{overdue ? " · overdue" : ""}
              </span>
            )}
            {task.assigneeName && <span>{task.assigneeName}</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleDelete(task)}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600"
          aria-label={`Delete ${task.title}`}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </li>
    );
  }

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-zinc-100">
          <ListTodo className="size-4 text-slate-500 dark:text-zinc-400" aria-hidden />
          Tasks
        </h2>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<ClipboardList className="size-4" />}
            onClick={() => void toggleChecklistPanel()}
            aria-expanded={showChecklistPanel}
          >
            Add checklist
          </Button>
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => { setShowForm((v) => !v); void ensureMembers(); }}>
            Add task
          </Button>
        </div>
      </div>

      {/* Add-checklist panel */}
      {showChecklistPanel && (
        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 p-3 dark:border-zinc-700">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">Add a checklist to this job</p>
          {pickerLoading && <div className="flex justify-center py-3"><Spinner /></div>}
          {picker && (
            <>
              {picker.lineItemCount > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  disabled={spawning}
                  onClick={() => void spawnFromLineItems()}
                >
                  From quote scope ({picker.lineItemCount} line item{picker.lineItemCount === 1 ? "" : "s"})
                </Button>
              )}
              {quotationId && (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full justify-start"
                  loading={aiLoading}
                  loadingLabel="Drafting…"
                  icon={<Sparkles className="size-4" />}
                  onClick={() => void draftWithAi()}
                >
                  Draft with AI
                </Button>
              )}
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {picker.templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      disabled={spawning}
                      onClick={() => void spawnFromTemplate(t.id, t.name)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <span className="min-w-0 truncate">{t.name}</span>
                      <span className="shrink-0 text-xs text-slate-500 dark:text-zinc-400">{t.itemCount} items</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {checklistError && <p role="alert" className="text-sm text-red-700">{checklistError}</p>}
        </div>
      )}

      {/* Progress strip */}
      {total > 0 && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span>{done} of {total} done</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-green-500 transition-all"
              style={{ width: `${pct}%` }}
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Task completion"
            />
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={(e) => void handleCreate(e)} className="mt-3 space-y-3 rounded-lg border border-slate-200 p-3 dark:border-zinc-700">
          <Field label="Title" htmlFor="task-title">
            <Input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First fix wiring" required />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Priority" htmlFor="task-priority">
              <Select id="task-priority" value={priority} onChange={(e) => setPriority(e.target.value as JobTaskPriority)}>
                {PRIORITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Due date" htmlFor="task-due">
              <Input id="task-due" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </Field>
            <Field label="Assignee" htmlFor="task-assignee">
              <Select id="task-assignee" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
              </Select>
            </Field>
          </div>
          {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving} loadingLabel="Adding…">Add task</Button>
          </div>
        </form>
      )}

      {loading && tasks.length === 0 && (
        <div className="flex justify-center py-6"><Spinner /></div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {!loading && !error && total === 0 && !showForm && (
        <p className="mt-4 text-center text-sm text-slate-500 dark:text-zinc-400">
          No tasks yet. Break the job into steps — or add a checklist to work the job start to finish.
        </p>
      )}

      {total > 0 && (
        <div className="mt-3 space-y-4">
          {groups.map((group) =>
            group.name === null ? (
              <ul key="ungrouped" className="divide-y divide-slate-100 dark:divide-zinc-800">
                {group.tasks.map(renderTaskRow)}
              </ul>
            ) : (
              <section
                key={group.name}
                className="rounded-lg border border-slate-200 p-2 dark:border-zinc-700"
                aria-label={`Checklist: ${group.name}`}
              >
                <div className="flex items-start justify-between gap-2 px-1">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      <ChevronDown className="size-3.5 shrink-0 text-slate-400" aria-hidden />
                      <span className="truncate">{group.name}</span>
                    </p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-green-500 transition-all"
                        style={{ width: `${group.progress.pctBp / 100}%` }}
                        role="progressbar"
                        aria-valuenow={group.progress.pctBp / 100}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${group.name} completion`}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {group.progress.done} of {group.progress.total} done
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteChecklist(group.name!, group.tasks.map((t) => t.id))}
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600"
                    aria-label={`Delete checklist ${group.name}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                <ul className="mt-1 divide-y divide-slate-100 dark:divide-zinc-800">
                  {group.tasks.map(renderTaskRow)}
                </ul>
              </section>
            ),
          )}
        </div>
      )}

      {aiDraft && (
        <ChecklistDraftDialog
          draft={aiDraft}
          saving={spawning}
          onAdd={(name, items) => void spawnAiDraft(name, items)}
          onCancel={() => setAiDraft(null)}
        />
      )}
    </Card>
  );
}
