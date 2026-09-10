import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { intParam } from "@/lib/query";

const ACTION_LABELS: Record<string, string> = {
  "quotation.create": "Created quotation",
  "quotation.status": "Changed quotation status",
  "invoice.create": "Created invoice",
  "invoice.email": "Emailed invoice",
  "invoice.status": "Changed invoice status",
  "credit-note.create": "Created credit note",
  "client.create": "Created client",
  "client.update": "Updated client",
  "client.import": "Imported clients",
  "calendar.event.create": "Created calendar event",
  "calendar.event.update": "Updated calendar event",
  "calendar.event.delete": "Deleted calendar event",
  "business.update": "Updated business settings",
  "business.logo.upload": "Uploaded logo",
  "business.logo.delete": "Deleted logo",
  "settings.test-email": "Tested email",
  "auth.signin_success": "Signed in",
  "auth.signin_failed": "Sign-in failed",
  "auth.guard_blocked": "Guard blocked",
  "onboarding.setup": "Completed onboarding",
  "shares.create": "Created share link",
  "ai.generate": "AI generation",
  "ai.review": "AI review",
};

export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "audit:read");

    const url = new URL(req.url);
    const page = intParam(url.searchParams.get("page"), 1, { min: 1 });
    const limit = Math.min(intParam(url.searchParams.get("limit"), 50, { min: 1 }), 100);
    const action = url.searchParams.get("action") ?? undefined;
    const userId = url.searchParams.get("userId") ?? undefined;
    const from = url.searchParams.get("from") ?? undefined;
    const to = url.searchParams.get("to") ?? undefined;

    const where: Record<string, unknown> = { businessId };
    if (action) where.action = action;
    if (userId) where.userId = userId;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to + "T23:59:59.999Z") } : {}),
      };
    }

    const [items, total] = await Promise.all([
      db.auditEvent.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          action: true,
          ip: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true } },
          quotation: { select: { id: true, quoteNumber: true, title: true } },
          invoice: { select: { id: true, invoiceNumber: true, title: true } },
        },
      }),
      db.auditEvent.count({ where }),
    ]);

    return jsonOk({
      items: items.map((e) => ({
        id: e.id,
        action: e.action,
        actionLabel: ACTION_LABELS[e.action] ?? e.action,
        userName: e.user?.name || e.user?.email || "System",
        userEmail: e.user?.email || null,
        resourceType: e.quotation ? "quotation" : e.invoice ? "invoice" : null,
        resourceName: e.quotation?.quoteNumber ?? e.invoice?.invoiceNumber ?? null,
        resourceTitle: e.quotation?.title ?? e.invoice?.title ?? null,
        ip: e.ip,
        createdAt: e.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
