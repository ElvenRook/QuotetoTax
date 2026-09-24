import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { importCsv, listImports } from "@/server/bank-import";
import { handleApiError, jsonOk, jsonError, getClientIp, requireContentLength } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/bank-imports — upload a CSV bank statement
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:create");

    const bucketKey = `bank-imports:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    // Pre-check before formData() buffers the body: 5 MB CSV + 64 KB overhead
    const reject = requireContentLength(req, 5 * 1024 * 1024 + 64 * 1024);
    if (reject) return reject;

    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return jsonError("No CSV file provided", 400);
    }

    if (!file.name.endsWith(".csv") && file.type !== "text/csv") {
      return jsonError("File must be a CSV", 400);
    }

    // Check file size before reading into memory (5 MB limit)
    const MAX_CSV_BYTES = 5 * 1024 * 1024;
    if (file.size > MAX_CSV_BYTES) {
      return jsonError("File too large — maximum 5 MB.", 413);
    }

    const csvText = await file.text();
    const result = await importCsv(session.user.id, businessId, file.name, csvText);

    await writeAudit({
      action: "bank_import.upload",
      userId: session.user.id,
      businessId,
      metadata: { importId: result.id, filename: file.name, transactionCount: result.transactionCount },
      ip: getClientIp(req),
    });

    return jsonOk(result, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// GET /api/bank-imports — list past imports
export async function GET() {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:read");
    const imports = await listImports(session.user.id, businessId);
    return jsonOk({ imports });
  } catch (e) {
    return handleApiError(e);
  }
}
