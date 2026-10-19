"use client";

import { cn } from "@/lib/cn";

export type JobTaskStatus = "OPEN" | "DONE";
export type JobTaskPriority = "LOW" | "NORMAL" | "HIGH";

export interface JobTask {
  id: string;
  jobId: string;
  title: string;
  description: string | null;
  status: JobTaskStatus;
  priority: JobTaskPriority;
  dueAt: string | null;
  position: number;
  checklistName: string | null;
  checklistTemplateId: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  completedAt: string | null;
  completedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobActivityItem {
  id: string;
  jobId: string;
  type: string;
  actorId: string | null;
  actorName: string | null;
  body: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  NOTE: "Note",
  TASK_CREATED: "Task added",
  TASK_UPDATED: "Task updated",
  TASK_COMPLETED: "Task completed",
  TASK_REOPENED: "Task reopened",
  TASK_DELETED: "Task deleted",
    JOB_STATUS_CHANGED: "Status changed",
    COST_ADDED: "Cost added",
    VARIATION_CREATED: "Variation raised",
    VARIATION_SENT: "Variation sent",
    VARIATION_APPROVED: "Variation approved",
    VARIATION_DECLINED: "Variation declined",
  };

export function statusChipClasses(status: JobTaskStatus): string {
  return status === "DONE"
    ? "bg-green-50 text-green-700"
    : "bg-blue-50 text-blue-700";
}

export function priorityChipClasses(priority: JobTaskPriority): string {
  switch (priority) {
    case "HIGH":
      return "bg-red-50 text-red-700";
    case "LOW":
      return "bg-zinc-100 text-zinc-600";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

export function formatDueDate(dueAt: string): string {
  const d = new Date(dueAt);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function isOverdue(task: JobTask): boolean {
  if (task.status !== "OPEN" || !task.dueAt) return false;
  const due = new Date(task.dueAt);
  due.setHours(23, 59, 59, 999);
  return due.getTime() < Date.now();
}

export function Chip({ label, className }: { label: string; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium", className)}>
      {label}
    </span>
  );
}
