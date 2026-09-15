import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError } from "@/server/api-utils";
import { parseTaxYear } from "@/server/tax-helpers";
import { buildTaxPack } from "@/server/tax-pack";
import { z } from "zod";

const querySchema = z.object({
  method: z.enum(["cash", "accruals"]).default("cash"),
});

// GET /api/self-assessment/[taxYear]/tax-pack — download full tax pack ZIP
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const taxYear = parseTaxYear((await params).taxYear);

    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      method: searchParams.get("method") ?? "cash",
    });
    const accountingMethod = parsed.success ? parsed.data.method : "cash";

    const { stream, filename } = await buildTaxPack({
      ownerId: orgCtx.session.user.id,
      taxYear,
      accountingMethod,
    });

    // Convert the PassThrough stream to a Buffer for the Response
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);

    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
