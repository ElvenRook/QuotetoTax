import { describe, expect, it } from "vitest";
import {
  canTransitionTask,
  compareTasks,
  isTaskOverdue,
  progressSummary,
  taskSortKey,
  JOB_TASK_PRIORITIES,
  JOB_TASK_STATUSES,
  type TaskSortable,
} from "@/lib/job-pm";

function task(overrides: Partial<TaskSortable> & { status: TaskSortable["status"] }): TaskSortable {
  return {
    priority: "NORMAL",
    dueAt: null,
    position: 0,
    createdAt: "2026-10-01T09:00:00.000Z",
    ...overrides,
  };
}

describe("JOB_TASK_STATUSES / JOB_TASK_PRIORITIES", () => {
  it("exposes the two-state status machine and three priorities", () => {
    expect(JOB_TASK_STATUSES).toEqual(["OPEN", "DONE"]);
    expect(JOB_TASK_PRIORITIES).toEqual(["LOW", "NORMAL", "HIGH"]);
  });
});

describe("canTransitionTask", () => {
  it("allows completing an OPEN task", () => {
    expect(canTransitionTask("OPEN", "complete")).toBe(true);
  });

  it("rejects completing an already-DONE task (no double stamp)", () => {
    expect(canTransitionTask("DONE", "complete")).toBe(false);
  });

  it("allows reopening a DONE task", () => {
    expect(canTransitionTask("DONE", "reopen")).toBe(true);
  });

  it("rejects reopening an OPEN task", () => {
    expect(canTransitionTask("OPEN", "reopen")).toBe(false);
  });
});

describe("taskSortKey / compareTasks", () => {
  it("keeps the raw key shape stable", () => {
    const k = taskSortKey(task({ status: "OPEN", priority: "HIGH", dueAt: "2026-10-05T00:00:00.000Z", position: 3 }));
    expect(k).toEqual([0, 0, Date.parse("2026-10-05T00:00:00.000Z"), 3, Date.parse("2026-10-01T09:00:00.000Z")]);
  });

  it("sorts open work before done, high priority first, earliest due first", () => {
    const doneHigh = task({ status: "DONE", priority: "HIGH" });
    const openLow = task({ status: "OPEN", priority: "LOW", createdAt: "2026-10-01T08:00:00.000Z" });
    const openHighDueLater = task({ status: "OPEN", priority: "HIGH", dueAt: "2026-10-20T00:00:00.000Z" });
    const openHighDueSooner = task({ status: "OPEN", priority: "HIGH", dueAt: "2026-10-10T00:00:00.000Z" });

    const sorted = [doneHigh, openLow, openHighDueLater, openHighDueSooner].sort(compareTasks);
    expect(sorted).toEqual([openHighDueSooner, openHighDueLater, openLow, doneHigh]);
  });

  it("places tasks without a due date after dated peers", () => {
    const noDue = task({ status: "OPEN", priority: "NORMAL" });
    const due = task({ status: "OPEN", priority: "NORMAL", dueAt: "2026-12-31T00:00:00.000Z" });
    expect(compareTasks(due, noDue)).toBeLessThan(0);
    expect(compareTasks(noDue, due)).toBeGreaterThan(0);
  });

  it("falls back to manual position then creation time", () => {
    const a = task({ status: "OPEN", position: 1, createdAt: "2026-10-02T00:00:00.000Z" });
    const b = task({ status: "OPEN", position: 2, createdAt: "2026-10-01T00:00:00.000Z" });
    expect(compareTasks(a, b)).toBeLessThan(0);

    const c = task({ status: "OPEN", position: 1, createdAt: "2026-10-01T00:00:00.000Z" });
    expect(compareTasks(a, c)).toBeGreaterThan(0);
  });

  it("returns 0 for identical keys", () => {
    const a = task({ status: "OPEN" });
    const b = task({ status: "OPEN" });
    expect(compareTasks(a, b)).toBe(0);
  });
});

describe("progressSummary", () => {
  it("returns zeroed progress for an empty list", () => {
    expect(progressSummary([])).toEqual({ total: 0, done: 0, open: 0, pctBp: 0 });
  });

  it("counts done/open and computes basis points", () => {
    const tasks = [
      { status: "DONE" as const },
      { status: "DONE" as const },
      { status: "OPEN" as const },
      { status: "OPEN" as const },
      { status: "OPEN" as const },
    ];
    expect(progressSummary(tasks)).toEqual({ total: 5, done: 2, open: 3, pctBp: 4000 });
  });

  it("rounds to the nearest basis point", () => {
    const tasks = [{ status: "DONE" as const }, { status: "OPEN" as const }, { status: "OPEN" as const }];
    // 1/3 = 3333.33… → 3333
    expect(progressSummary(tasks).pctBp).toBe(3333);
  });

  it("reports 10000 when every task is done", () => {
    expect(progressSummary([{ status: "DONE" }, { status: "DONE" }]).pctBp).toBe(10_000);
  });
});

describe("isTaskOverdue", () => {
  const now = new Date("2026-10-15T12:00:00.000Z");

  it("is false for done tasks even with a past due date", () => {
    expect(isTaskOverdue({ status: "DONE", dueAt: "2026-10-01T00:00:00.000Z" }, now)).toBe(false);
  });

  it("is false when there is no due date", () => {
    expect(isTaskOverdue({ status: "OPEN", dueAt: null }, now)).toBe(false);
  });

  it("is true when an open task's due date is in the past", () => {
    expect(isTaskOverdue({ status: "OPEN", dueAt: "2026-10-14T23:59:59.000Z" }, now)).toBe(true);
  });

  it("is false when the due date is still ahead", () => {
    expect(isTaskOverdue({ status: "OPEN", dueAt: "2026-10-16T00:00:00.000Z" }, now)).toBe(false);
  });

  it("treats an unparseable due date as not overdue", () => {
    expect(isTaskOverdue({ status: "OPEN", dueAt: "not-a-date" }, now)).toBe(false);
  });
});
