import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { fetchQboCatalog } from "@/server/qbo-push";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/settings/integrations/quickbooks/catalog — live QBO Items +
// Accounts for the mapping dropdowns. Requires a connected QuickBooks
// account (409 otherwise); the UI falls back to free-text ids without it.
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const rl = rateLimitHeaders(`qbo-catalog:${orgCtx.businessId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;
    const catalog = await fetchQboCatalog(orgCtx.businessId);
    return jsonOk(catalog);
  } catch (e) {
    return handleApiError(e);
  }
}
