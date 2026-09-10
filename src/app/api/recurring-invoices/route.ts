import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createRecurringInvoice, listRecurringInvoices } from "@/server/recurring-invoices";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const createSchema = z.object({
  clientId: z.string().nullish(),
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  isCisReverseCharge: z.boolean().optional(),
  frequency: z.enum(["WEEKLY", "MONTHLY", "QUARTERLY", "ANNUALLY"]),
  interval: z.number().int().min(1).max(12).optional(),
  dayOfMonth: z.number().int().min(1).max(28).nullish(),
  startAt: z.string().min(1),
  endAfterCount: z.number().int().min(1).nullish(),
  endAt: z.string().nullish(),
  remindDaysBefore: z.number().int().min(0).max(30).optional(),
  lineItems: z
    .array(
      z.object({
        category: z.enum(["LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER"]).optional(),
        description: z.string().min(1),
        quantity: z.number().min(0),
        unit: z.string().optional(),
        unitCostPence: z.number().nullable().optional(),
        labourHours: z.number().nullable().optional(),
        labourRatePencePerHour: z.number().nullable().optional(),
        markupBp: z.number().int().min(0).max(100000).nullable().optional(),
        vatRateBp: z.number().int().min(0).max(100000).optional(),
        attributesJson: z.string().optional(),
      }),
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "recurringInvoice:create");
    const limited = rateLimitHeaders(`create-recurring:${getClientIp(req)}`, { limit: 20, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid recurring invoice", 400, parsed.error.flatten().fieldErrors);
    }

    const recurring = await createRecurringInvoice(session.user.id, businessId, parsed.data);

    await writeAudit({
      action: "recurring-invoice.create",
      userId: session.user.id,
      businessId,
      metadata: { recurringInvoiceId: recurring.id, title: recurring.title },
      ip: getClientIp(req),
    });
    return jsonOk({ recurring }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "recurringInvoice:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const VALID_STATUSES = ["ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"];
    const result = await listRecurringInvoices(session.user.id, businessId, {
      q: url.searchParams.get("q") ?? undefined,
      status: status && VALID_STATUSES.includes(status) ? (status as "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED") : undefined,
      page: intParam(url.searchParams.get("page"), 1, { min: 1 }),
      limit: intParam(url.searchParams.get("limit"), 20, { min: 1 }),
    });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
