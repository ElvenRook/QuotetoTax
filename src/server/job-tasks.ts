import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import {
  canTransitionTask,
  compareTasks,
  templateToTaskDrafts,
  type JobTaskPriority,
  type JobTaskStatus,
} from "@/lib/job-pm";
import {
  SNAG_TEMPLATE,
  checklistTemplateById,
  matchTemplatesForTrade,
  parseChecklistTemplates,
} from "@/lib/checklist-templates";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface JobTaskDto {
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

export type JobActivityType =
  | "NOTE"
  | "TASK_CREATED"
  | "TASK_COMPLETED"
  | "TASK_REOPENED"
  | "TASK_UPDATED"
  | "TASK_DELETED"
  | "JOB_STATUS_CHANGED"
  | "COST_ADDED"
  | "VARIATION_CREATED"
  | "VARIATION_SENT"
  | "VARIATION_APPROVED"
  | "VARIATION_DECLINED";

export interface JobActivityDto {
  id: string;
  jobId: string;
  type: JobActivityType;
  body: string | null;
  actorId: string | null;
  actorName: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Serializers
// ---------------------------------------------------------------------------

interface TaskRow {
  id: string;
  jobId: string;
  organizationId: string | null;
  title: string;
  description: string | null;
  status: JobTaskStatus;
  priority: JobTaskPriority;
  dueAt: Date | null;
  position: number;
  checklistName: string | null;
  checklistTemplateId: string | null;
  assigneeId: string | null;
  assignee: { name: string | null } | null;
  completedAt: Date | null;
  completedBy: { name: string | null } | null;
  createdAt: Date;
  updatedAt: Date;
}

function serializeTask(t: TaskRow): JobTaskDto {
  return {
    id: t.id,
    jobId: t.jobId,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueAt: t.dueAt?.toISOString() ?? null,
    position: t.position,
    checklistName: t.checklistName,
    checklistTemplateId: t.checklistTemplateId,
    assigneeId: t.assigneeId,
    assigneeName: t.assignee?.name || null,
    completedAt: t.completedAt?.toISOString() ?? null,
    completedByName: t.completedBy?.name || null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

interface ActivityRow {
  id: string;
  jobId: string;
  type: JobActivityType;
  body: string | null;
  actorId: string | null;
  actor: { name: string | null } | null;
  metadataJson: string | null;
  createdAt: Date;
}

function serializeActivity(a: ActivityRow): JobActivityDto {
  let metadata: Record<string, unknown> | null = null;
  if (a.metadataJson) {
    try {
      const parsed: unknown = JSON.parse(a.metadataJson);
      metadata = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      metadata = null;
    }
  }
  return {
    id: a.id,
    jobId: a.jobId,
    type: a.type,
    body: a.body,
    actorId: a.actorId,
    actorName: a.actor?.name || null,
    metadata,
    createdAt: a.createdAt.toISOString(),
  };
}

const TASK_SELECT = {
  id: true,
  jobId: true,
  organizationId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueAt: true,
  position: true,
  checklistName: true,
  checklistTemplateId: true,
  assigneeId: true,
  assignee: { select: { name: true } },
  completedAt: true,
  completedBy: { select: { name: true } },
  createdAt: true,
  updatedAt: true,
} as const;

const ACTIVITY_SELECT = {
  id: true,
  jobId: true,
  type: true,
  body: true,
  actorId: true,
  actor: { select: { name: true } },
  metadataJson: true,
  createdAt: true,
} as const;

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

interface JobRow {
  id: string;
  organizationId: string | null;
}

async function assertJob(businessId: string, jobId: string): Promise<JobRow> {
  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    select: { id: true, organizationId: true },
  });
  if (!job) throw new ApiError("Job not found", 404);
  return job;
}

async function assertTask(businessId: string, taskId: string): Promise<TaskRow> {
  const task = await db.jobTask.findFirst({
    where: { id: taskId, businessId },
    select: TASK_SELECT,
  });
  if (!task) throw new ApiError("Task not found", 404);
  return task;
}

/** Assignees must be members of the business's organisation (mirrors calendar). */
async function assertAssignee(
  businessId: string,
  assigneeId: string,
): Promise<string | null> {
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? null;
  if (!organizationId) throw new ApiError("Assignee not found", 404);
  const member = await db.member.findFirst({
    where: { userId: assigneeId, organizationId },
    select: { userId: true },
  });
  if (!member) throw new ApiError("Assignee not found", 404);
  return organizationId;
}

// ---------------------------------------------------------------------------
// Activity (append-only) — also called from job-costing.ts
// ---------------------------------------------------------------------------

export async function recordJobActivity(input: {
  businessId: string;
  organizationId: string | null;
  jobId: string;
  type: JobActivityType;
  actorId?: string | null;
  body?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  await db.jobActivity.create({
    data: {
      businessId: input.businessId,
      organizationId: input.organizationId,
      jobId: input.jobId,
      type: input.type,
      body: input.body ?? null,
      actorId: input.actorId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export interface JobTaskCreateInput {
  title: string;
  description?: string | null;
  priority?: JobTaskPriority;
  dueAt?: Date | null;
  assigneeId?: string | null;
  checklistName?: string | null;
}

export interface JobTaskUpdateInput {
  title?: string;
  description?: string | null;
  priority?: JobTaskPriority;
  dueAt?: Date | null;
  assigneeId?: string | null;
  position?: number;
}

export async function listJobTasks(businessId: string, jobId: string): Promise<JobTaskDto[]> {
  await assertJob(businessId, jobId);
  const rows = await db.jobTask.findMany({
    where: { jobId, businessId },
    select: TASK_SELECT,
  });
  return rows.map(serializeTask).sort((a, b) => compareTasks(a, b));
}

export async function createJobTask(
  businessId: string,
  jobId: string,
  actorId: string,
  input: JobTaskCreateInput,
): Promise<JobTaskDto> {
  const job = await assertJob(businessId, jobId);
  let organizationId = job.organizationId;
  if (input.assigneeId) {
    organizationId = await assertAssignee(businessId, input.assigneeId);
  }

  const maxPos = await db.jobTask.aggregate({
    where: { jobId, businessId },
    _max: { position: true },
  });

  const row = await db.jobTask.create({
    data: {
      businessId,
      organizationId,
      jobId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      priority: input.priority ?? "NORMAL",
      dueAt: input.dueAt ?? null,
      checklistName: input.checklistName?.trim() || null,
      assigneeId: input.assigneeId ?? null,
      position: (maxPos._max.position ?? -1) + 1,
    },
    select: TASK_SELECT,
  });

  await recordJobActivity({
    businessId,
    organizationId,
    jobId,
    type: "TASK_CREATED",
    actorId,
    metadata: { taskId: row.id, title: row.title },
  });

  return serializeTask(row);
}

export async function updateJobTask(
  businessId: string,
  taskId: string,
  actorId: string,
  input: JobTaskUpdateInput,
): Promise<JobTaskDto> {
  const existing = await assertTask(businessId, taskId);
  let organizationId: string | null = null;
  if (input.assigneeId) {
    organizationId = await assertAssignee(businessId, input.assigneeId);
  }

  const row = await db.jobTask.update({
    where: { id: taskId },
    data: {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description?.trim() || null } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
      ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId || null } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      ...(organizationId !== null ? { organizationId } : {}),
    },
    select: TASK_SELECT,
  });

  await recordJobActivity({
    businessId,
    organizationId: row.organizationId,
    jobId: existing.jobId,
    type: "TASK_UPDATED",
    actorId,
    metadata: { taskId, title: row.title },
  });

  return serializeTask(row);
}

export async function setJobTaskStatus(
  businessId: string,
  taskId: string,
  actorId: string,
  status: JobTaskStatus,
): Promise<JobTaskDto> {
  const existing = await assertTask(businessId, taskId);
  const action = status === "DONE" ? "complete" : "reopen";
  if (!canTransitionTask(existing.status, action)) {
    throw new ApiError(
      status === "DONE" ? "Task is already complete" : "Task is already open",
      409,
    );
  }

  const now = new Date();
  const row = await db.jobTask.update({
    where: { id: taskId },
    data:
      status === "DONE"
        ? { status: "DONE", completedAt: now, completedById: actorId }
        : { status: "OPEN", completedAt: null, completedById: null },
    select: TASK_SELECT,
  });

  await recordJobActivity({
    businessId,
    organizationId: row.organizationId,
    jobId: existing.jobId,
    type: status === "DONE" ? "TASK_COMPLETED" : "TASK_REOPENED",
    actorId,
    metadata: { taskId, title: row.title },
  });

  return serializeTask(row);
}

export async function deleteJobTask(businessId: string, taskId: string, actorId: string): Promise<void> {
  const existing = await assertTask(businessId, taskId);
  await db.jobTask.delete({ where: { id: taskId } });
  await recordJobActivity({
    businessId,
    organizationId: existing.organizationId,
    jobId: existing.jobId,
    type: "TASK_DELETED",
    actorId,
    metadata: { taskId, title: existing.title },
  });
}

// ---------------------------------------------------------------------------
// PM-2 checklists
// ---------------------------------------------------------------------------

export interface ChecklistSpawnInput {
  name: string;
  templateId?: string;
  items?: Array<{ title: string; description?: string | null }>;
}

export interface ChecklistPickerDto {
  templates: Array<{ id: string; name: string; tradeType: string | null; itemCount: number }>;
  tradeType: string | null;
  lineItemCount: number;
}

/** Resolve template items — supports the built-in snag list and settings templates. */
async function resolveTemplateDrafts(
  businessId: string,
  templateId: string,
): Promise<Array<{ title: string; description: string | null }>> {
  if (templateId === SNAG_TEMPLATE.id) {
    return templateToTaskDrafts(SNAG_TEMPLATE.items);
  }
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { checklistTemplatesJson: true },
  });
  const template = checklistTemplateById(
    parseChecklistTemplates(settings?.checklistTemplatesJson),
    templateId,
  );
  if (!template) throw new ApiError("Checklist template not found", 404);
  return templateToTaskDrafts(template.items);
}

/**
 * Spawn a checklist onto a job: one JobTask per item, sequential positions,
 * one TASK_CREATED activity row per item (checklist name in metadata).
 * Explicit `items` win over `templateId` resolution.
 */
export async function createChecklist(
  businessId: string,
  jobId: string,
  actorId: string,
  input: ChecklistSpawnInput,
): Promise<JobTaskDto[]> {
  const job = await assertJob(businessId, jobId);
  const name = input.name.trim();
  if (!name) throw new ApiError("Checklist name is required", 400);

  const drafts = input.items?.length
    ? templateToTaskDrafts(input.items)
    : input.templateId
      ? await resolveTemplateDrafts(businessId, input.templateId)
      : [];
  if (drafts.length === 0) throw new ApiError("Checklist has no items", 400);

  const maxPos = await db.jobTask.aggregate({
    where: { jobId, businessId },
    _max: { position: true },
  });
  let position = (maxPos._max.position ?? -1) + 1;

  const created: JobTaskDto[] = [];
  for (const draft of drafts) {
    const row = await db.jobTask.create({
      data: {
        businessId,
        organizationId: job.organizationId,
        jobId,
        title: draft.title,
        description: draft.description,
        priority: "NORMAL",
        checklistName: name,
        checklistTemplateId: input.templateId ?? null,
        position: position++,
      },
      select: TASK_SELECT,
    });
    await recordJobActivity({
      businessId,
      organizationId: job.organizationId,
      jobId,
      type: "TASK_CREATED",
      actorId,
      metadata: { taskId: row.id, title: row.title, checklistName: name },
    });
    created.push(serializeTask(row));
  }
  return created;
}

/**
 * Spawn a checklist from the job's parent quotation confirmed line items —
 * one task per line item (description → title), ordered by sortOrder.
 */
export async function spawnChecklistFromLineItems(
  businessId: string,
  jobId: string,
  actorId: string,
  name?: string,
): Promise<JobTaskDto[]> {
  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    select: {
      id: true,
      organizationId: true,
      quotation: {
        select: {
          lineItems: {
            where: { isConfirmed: true },
            orderBy: { sortOrder: "asc" },
            select: { description: true, attributesJson: true },
          },
        },
      },
    },
  });
  if (!job) throw new ApiError("Job not found", 404);

  const items = job.quotation.lineItems
    .map((li) => ({ title: li.description.trim() }))
    .filter((i) => i.title.length > 0);
  if (items.length === 0) {
    throw new ApiError("This job's quotation has no confirmed line items to spawn", 400);
  }

  return createChecklist(businessId, jobId, actorId, {
    name: (name?.trim() || "Quote scope").slice(0, 120),
    items,
  });
}

/** Delete many tasks in one job — every id must belong to the job or 404. */
export async function deleteJobTasks(
  businessId: string,
  jobId: string,
  actorId: string,
  taskIds: string[],
): Promise<{ deleted: number }> {
  const job = await assertJob(businessId, jobId);
  const rows = await db.jobTask.findMany({
    where: { id: { in: taskIds }, jobId, businessId },
    select: { id: true, title: true },
  });
  if (rows.length !== new Set(taskIds).size) {
    throw new ApiError("One or more tasks not found", 404);
  }
  await db.jobTask.deleteMany({ where: { id: { in: rows.map((r) => r.id) }, jobId, businessId } });
  for (const row of rows) {
    await recordJobActivity({
      businessId,
      organizationId: job.organizationId,
      jobId,
      type: "TASK_DELETED",
      actorId,
      metadata: { taskId: row.id, title: row.title },
    });
  }
  return { deleted: rows.length };
}

/** Data for the job-detail "Add checklist" picker: trade-sorted templates + line-item count. */
export async function getChecklistPickerData(
  businessId: string,
  jobId: string,
): Promise<ChecklistPickerDto> {
  const job = await db.jobCosting.findFirst({
    where: { id: jobId, businessId },
    select: {
      quotation: {
        select: {
          tradeType: true,
          lineItems: { where: { isConfirmed: true }, select: { id: true } },
        },
      },
    },
  });
  if (!job) throw new ApiError("Job not found", 404);

  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { checklistTemplatesJson: true },
  });
  const saved = parseChecklistTemplates(settings?.checklistTemplatesJson);
  const all = matchTemplatesForTrade([SNAG_TEMPLATE, ...saved], job.quotation.tradeType);

  return {
    templates: all.map((t) => ({
      id: t.id,
      name: t.name,
      tradeType: t.tradeType ?? null,
      itemCount: t.items.length,
    })),
    tradeType: job.quotation.tradeType ?? null,
    lineItemCount: job.quotation.lineItems.length,
  };
}

// ---------------------------------------------------------------------------
// Activity feed
// ---------------------------------------------------------------------------

export async function listJobActivity(
  businessId: string,
  jobId: string,
  opts: { limit?: number } = {},
): Promise<JobActivityDto[]> {
  await assertJob(businessId, jobId);
  const rows = await db.jobActivity.findMany({
    where: { jobId, businessId },
    select: ACTIVITY_SELECT,
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(opts.limit ?? 50, 1), 200),
  });
  return rows.map(serializeActivity);
}

export async function createJobNote(
  businessId: string,
  jobId: string,
  actorId: string,
  body: string,
): Promise<JobActivityDto> {
  const job = await assertJob(businessId, jobId);
  const row = await db.jobActivity.create({
    data: {
      businessId,
      organizationId: job.organizationId,
      jobId,
      type: "NOTE",
      body: body.trim(),
      actorId,
    },
    select: ACTIVITY_SELECT,
  });
  return serializeActivity(row);
}
