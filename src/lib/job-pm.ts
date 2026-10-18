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
