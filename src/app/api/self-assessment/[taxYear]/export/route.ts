import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { buildSelfAssessment, exportSelfAssessmentCsv } from "@/server/self-assessment";
import { handleApiError, jsonError } from "@/server/api-utils";
import { z } from "zod";

const querySchema = z.object({
  method: z.enum(["cash", "accruals"]).default("cash"),
});

// GET /api/self-assessment/[taxYear]/export — download SA103 CSV
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      method: searchParams.get("method") ?? "cash",
    });
    const accountingMethod = parsed.success ? parsed.data.method : "cash";

    const result = await buildSelfAssessment(orgCtx.session.user.id, taxYear, accountingMethod);
    const csv = exportSelfAssessmentCsv(result);
    const filename = `SA103-${result.taxYearLabel.replace("/", "-")}.csv`;

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
