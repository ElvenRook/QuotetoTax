import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import {
  listTaxQuarters,
  ensureTaxQuartersForYear,
  currentTaxYearAndQuarter,
  computeTurnoverAndForm,
} from "@/server/tax-quarters";
import { buildYearToDateSummary } from "@/lib/calc/quarterly";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getBusinessWithSettings } from "@/server/businesses";
import { rateLimitHeaders } from "@/server/rate-limit";

const ensureQuartersSchema = z.object({
  taxYear: z.number().int().min(2000).max(2100),
});

// GET /api/tax-quarters?taxYear=2026 — list quarters, optionally filtered by year
// GET /api/tax-quarters?summary=true&taxYear=2026 — return year-to-date summary
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const url = new URL(req.url);
    const taxYearParam = url.searchParams.get("taxYear");
    const summary = url.searchParams.get("summary") === "true";
    const taxYear = taxYearParam ? Number(taxYearParam) : undefined;

    if (taxYearParam && (!Number.isFinite(taxYear) || taxYear! < 2000 || taxYear! > 2100)) {
      return jsonError("Invalid tax year", 400);
    }

    if (summary) {
      // Return the full year-to-date summary with quarterly breakdown
      const business = await getBusinessWithSettings(session.user.id, businessId);
      if (!business) return jsonError("Business not found", 404);

      const targetYear = taxYear ?? currentTaxYearAndQuarter().taxYear;
      const accountingMethod = business.settings?.accountingMethod ?? "cash";
      const ytd = await buildYearToDateSummary(business.id, targetYear, accountingMethod);
      return jsonOk(ytd);
    }

    const quarters = await listTaxQuarters(session.user.id, businessId, taxYear);
    const { taxYear: currentYear, quarter: currentQtr } = currentTaxYearAndQuarter();
    const targetYear = taxYear ?? currentYear;
    const { turnoverPence, detectedForm } = await computeTurnoverAndForm(session.user.id, businessId, targetYear);

    const business = await getBusinessWithSettings(session.user.id, businessId);
    const taxFormPreference = business?.settings?.taxFormPreference ?? null;

    return jsonOk({
      quarters,
      currentYear,
      currentQuarter: currentQtr,
      turnoverPence,
      detectedForm,
      taxFormPreference,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/tax-quarters — ensure quarters exist for a given tax year
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const body = await readJson(req);
    const parsed = ensureQuartersSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const { taxYear } = parsed.data;

    const quarters = await ensureTaxQuartersForYear(session.user.id, businessId, taxYear);
    await writeAudit({
      action: "tax-quarter.ensure",
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { taxYear },
    });

    return jsonOk(quarters, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
