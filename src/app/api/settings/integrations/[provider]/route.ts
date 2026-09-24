import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import {
  isValidProvider,
  upsertIntegrationConfig,
  getIntegrationConfigs,
  deleteIntegrationConfig,
  type OAuthProvider,
} from "@/server/integrations";


// ---------------------------------------------------------------------------
// Request body schema
// ---------------------------------------------------------------------------

const saveConfigSchema = z.object({
  clientId: z.string().min(1, "Client ID is required"),
  clientSecret: z.string().min(1, "Client Secret is required"),
  redirectUri: z.string().url().optional(),
  environment: z.string().optional(),
});

// ---------------------------------------------------------------------------
// GET /api/settings/integrations — list all providers (safe output)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const configs = await getIntegrationConfigs(orgCtx.businessId);
    return jsonOk({ configs });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// POST /api/settings/integrations/[provider] — save credentials
// ---------------------------------------------------------------------------

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;

    if (!isValidProvider(providerParam)) {
      return jsonError("Invalid provider. Must be xero, quickbooks, or freeagent.", 400);
    }
    const provider = providerParam as OAuthProvider;

    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = saveConfigSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request body", 400, parsed.error.flatten().fieldErrors);
    }

    const { clientId, clientSecret, redirectUri, environment } = parsed.data;

    await upsertIntegrationConfig(orgCtx.businessId, provider, {
      clientId,
      clientSecret,
      redirectUri,
      environment,
    });

    // Return safe output (no secrets)
    const configs = await getIntegrationConfigs(orgCtx.businessId);
    const config = configs.find((c) => c.provider === provider);

    return jsonOk({ saved: true, config });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/settings/integrations/[provider] — remove credentials
// ---------------------------------------------------------------------------

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;

    if (!isValidProvider(providerParam)) {
      return jsonError("Invalid provider", 400);
    }
    const provider = providerParam as OAuthProvider;

    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    await deleteIntegrationConfig(orgCtx.businessId, provider);

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
