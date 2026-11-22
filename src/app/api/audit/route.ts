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
  "auth.signin_blocked": "Sign-in rate-limited",
  "auth.reset_blocked": "Password reset rate-limited",
  "auth.challenge_failed": "Bot challenge failed",
  "auth.complexity_blocked": "Weak password rejected",
  "auth.guard_blocked": "Guard blocked",
  "onboarding.setup": "Completed onboarding",
  "shares.create": "Created share link",
  "ai.generate": "AI generation",
  "ai.review": "AI review",
  "ai.guard_blocked": "AI guard blocked",
  "security.rate_limited": "Rate-limited",
  "business.create": "Created business",
  "api_key.created": "Created API key",
  "api_key.revoked": "Revoked API key",
  "purchase_order.created": "Created purchase order",
  "purchase_order.updated": "Updated purchase order",
  "purchase_order.deleted": "Deleted purchase order",
  "purchase_order.status_changed": "Changed purchase order status",
  "purchase_order.invoice_linked": "Linked invoice to PO",
  "purchase_order.invoice_unlinked": "Unlinked invoice from PO",
  "supplier.created": "Created supplier",
  "supplier.updated": "Updated supplier",
  "supplier.deleted": "Deleted supplier",
  "webhook.created": "Created webhook",
  "webhook.updated": "Updated webhook",
  "webhook.deleted": "Deleted webhook",
  "floor_plan.uploaded": "Uploaded floor plan",
  "floor_plan.deleted": "Deleted floor plan",
  "floor_plan.calibrated": "Calibrated floor plan",
  "floor_plan.detected": "Ran floor plan detection",
  "floor_plan.trade_items_generated": "Generated floor plan items",
  "floor_plan.rooms_updated": "Updated floor plan rooms",
  "floor_plan.room_added": "Added floor plan room",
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

    // Includes org-less events (auth.*, email webhooks) — but only the
    // caller's own: businessId: null rows are shared across tenants (R-03).
    const where: Record<string, unknown> = {
      OR: [
        { businessId },
        { businessId: null, userId: orgCtx.session.user.id },
      ],
    };
    if (action) where.action = { startsWith: action };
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
