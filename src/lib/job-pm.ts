// Pure job project-management (PM-1) domain logic — task transitions,
// ordering and progress. No I/O, no Prisma, no server-only imports:
// shared by the DAO (src/server/job-tasks.ts) and client components.

export const JOB_TASK_STATUSES = ["OPEN", "DONE"] as const;
export type JobTaskStatus = (typeof JOB_TASK_STATUSES)[number];

export const JOB_TASK_PRIORITIES = ["LOW", "NORMAL", "HIGH"] as const;
export type JobTaskPriority = (typeof JOB_TASK_PRIORITIES)[number];

export type JobTaskAction = "complete" | "reopen";

/**
 * Two-state machine: OPEN → DONE (complete) and DONE → OPEN (reopen).
 * Completing an already-DONE task (or reopening an OPEN one) is rejected so
 * callers never double-stamp completedAt / double-write activity rows.
 */
export function canTransitionTask(status: JobTaskStatus, action: JobTaskAction): boolean {
  if (action === "complete") return status === "OPEN";
  return status === "DONE";
}

const PRIORITY_RANK: Record<JobTaskPriority, number> = { HIGH: 0, NORMAL: 1, LOW: 2 };

export interface TaskSortable {
  status: JobTaskStatus;
  priority: JobTaskPriority;
  dueAt: string | null;
  position: number;
  createdAt: string;
}

/**
 * Sort key for the job task list: incomplete work first (so the feed reads
 * as a to-do list), then priority, then earliest due date (no-due last),
 * then manual position, then creation order for stability.
 */
export function taskSortKey(t: TaskSortable): [number, number, number, number, number] {
  return [
    t.status === "DONE" ? 1 : 0,
    PRIORITY_RANK[t.priority],
    t.dueAt ? Date.parse(t.dueAt) : Number.MAX_SAFE_INTEGER,
    t.position,
    Date.parse(t.createdAt),
  ];
}

export function compareTasks(a: TaskSortable, b: TaskSortable): number {
  const ka = taskSortKey(a);
  const kb = taskSortKey(b);
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return ka[i] - kb[i];
  }
  return 0;
}

export interface TaskProgress {
  total: number;
  done: number;
  open: number;
  /** Completion percentage in basis points (10000 = fully done). */
  pctBp: number;
}

export function progressSummary(tasks: ReadonlyArray<{ status: JobTaskStatus }>): TaskProgress {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "DONE").length;
  return { total, done, open: total - done, pctBp: total === 0 ? 0 : Math.round((done / total) * 10_000) };
}

/** An open task is overdue when its due date is before `now`. Done tasks never are. */
export function isTaskOverdue(
  task: { status: JobTaskStatus; dueAt: string | null },
  now: Date = new Date(),
): boolean {
  if (task.status === "DONE" || !task.dueAt) return false;
  const due = Date.parse(task.dueAt);
  return Number.isFinite(due) && due < now.getTime();
}

// ---------------------------------------------------------------------------
// PM-2 checklists — a checklist is a group of tasks sharing a checklistName.
// ---------------------------------------------------------------------------

export interface ChecklistGroupable extends TaskSortable {
  checklistName: string | null;
}

export interface ChecklistGroup<T extends ChecklistGroupable> {
  /** null = free-standing tasks (not part of a checklist). */
  name: string | null;
  tasks: T[];
  progress: TaskProgress;
}

/**
 * Group tasks into checklists: named groups first (alphabetical), ungrouped
 * tasks last; tasks inside each group ordered by the standard task sort.
 */
export function groupTasksByChecklist<T extends ChecklistGroupable>(
  tasks: ReadonlyArray<T>,
): Array<ChecklistGroup<T>> {
  const byName = new Map<string, T[]>();
  const loose: T[] = [];
  for (const t of tasks) {
    const name = t.checklistName?.trim() || null;
    if (name === null) {
      loose.push(t);
      continue;
    }
    const bucket = byName.get(name);
    if (bucket) bucket.push(t);
    else byName.set(name, [t]);
  }

  const groups: Array<ChecklistGroup<T>> = [];
  for (const name of [...byName.keys()].sort((a, b) => a.localeCompare(b))) {
    const group = (byName.get(name) ?? []).slice().sort(compareTasks);
    groups.push({ name, tasks: group, progress: progressSummary(group) });
  }
  if (loose.length > 0) {
    const sorted = loose.slice().sort(compareTasks);
    groups.push({ name: null, tasks: sorted, progress: progressSummary(sorted) });
  }
  return groups;
}

/** Map template/line-item items to bare task drafts (title + optional description). */
export function templateToTaskDrafts(
  items: ReadonlyArray<{ title: string; description?: string | null }>,
): Array<{ title: string; description: string | null }> {
  const out: Array<{ title: string; description: string | null }> = [];
  for (const item of items) {
    const title = item.title.trim();
    if (!title) continue;
    const description = item.description?.trim() || null;
    out.push(description ? { title, description } : { title, description: null });
    if (out.length >= 100) break;
  }
  return out;
}
