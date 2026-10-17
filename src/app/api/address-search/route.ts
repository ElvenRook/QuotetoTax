import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { searchAddresses } from "@/server/address-lookup";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/address-search?q=… — UK address candidates for form autofill.
// Backed by free keyless APIs (Postcodes.io / Nominatim); never throws —
// an empty results array means "keep typing manually".
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "client:read");

    const rl = rateLimitHeaders(`address-search:${orgCtx.session.user.id}`, {
      limit: 30,
      windowMs: 60_000,
    });
    if (rl) return rl;

    const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (q.length < 2) {
      return jsonError("Enter at least 2 characters to search", 400);
    }
    if (q.length > 120) {
      return jsonError("Search query is too long", 400);
    }

    const results = await searchAddresses(q);
    return jsonOk({ results });
  } catch (e) {
    return handleApiError(e, { url: "/api/address-search", method: "GET" });
  }
}
