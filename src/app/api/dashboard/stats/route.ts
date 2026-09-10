import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getDashboardStats, getUserMetrics, getInvoiceUserMetrics } from "@/server/quotations";
import { getInvoiceDashboardStats } from "@/server/invoices";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { db } from "@/server/db";

// GET /api/dashboard/stats
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");

    const wantTeam = req.nextUrl.searchParams.get("team") === "1";

    if (wantTeam) {
      // Lightweight team metrics endpoint
      const biz = await db.business.findUnique({ where: { id: businessId }, select: { organizationId: true } });
      const orgId = biz?.organizationId;
      const [memberCount, recentActivityCount] = await Promise.all([
        orgId ? db.member.count({ where: { organizationId: orgId } }) : Promise.resolve(1),
        db.auditEvent.count({
          where: {
            businessId,
            createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
          },
        }),
      ]);
      return jsonOk({ memberCount, recentActivityCount });
    }

    const wantUser = req.nextUrl.searchParams.get("user") === "1";

    if (wantUser) {
      const [metrics, invoiceMetrics] = await Promise.all([
        getUserMetrics(session.user.id, businessId),
        getInvoiceUserMetrics(session.user.id, businessId),
      ]);
      return jsonOk({ ...metrics, invoicesValueCreatedPence: invoiceMetrics.valueCreatedPence });
    }

    const [stats, receivables] = await Promise.all([
      getDashboardStats(session.user.id, businessId),
      getInvoiceDashboardStats(session.user.id, businessId),
    ]);
    return jsonOk({ ...stats, receivables });
  } catch (e) {
    return handleApiError(e);
  }
}