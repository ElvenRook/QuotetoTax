import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, createHash, createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { getIntegrationConfig } from "@/server/integrations";

// ---------------------------------------------------------------------------
// Token encryption — AES-256-GCM with per-record IV
// ---------------------------------------------------------------------------

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
/** GCM authentication-tag length in bytes — pinned on both cipher and decipher. */
const AUTH_TAG_LENGTH = 16;

/**
 * Derive a 256-bit encryption key from the BETTER_AUTH_SECRET.
 * We use SHA-256 to get a fixed-length key regardless of secret length.
 */
function deriveKey(): Buffer {
  return createHash("sha256").update(env.authSecret).digest();
}

/**
 * Encrypt a plaintext string. Returns base64-encoded iv:authTag:ciphertext.
 */
export function encrypt(plaintext: string): string {
  const key = deriveKey();
  const iv = randomBytes(IV_LENGTH);
  // authTagLength is explicit (semgrep gcm-no-tag-length): Node's default is
  // 16 bytes for AES-GCM, so this is byte-identical to the historical format —
  // stored `iv:tag:ciphertext` rows decrypt unchanged — it just stops relying
  // on the implicit default for an authentication-critical parameter.
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");

  const authTag = cipher.getAuthTag();

  // Format: base64(iv):base64(authTag):base64(ciphertext)
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypt an encrypted string (format: iv:authTag:ciphertext).
 */
export function decrypt(encrypted: string): string {
  const key = deriveKey();
  const [ivB64, authTagB64, ciphertext] = encrypted.split(":");

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "base64", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

// ---------------------------------------------------------------------------
// OAuth provider configuration
// ---------------------------------------------------------------------------

export type OAuthProvider = "xero" | "quickbooks" | "freeagent";

interface ProviderConfig {
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export async function getProviderConfig(
  provider: OAuthProvider,
  businessId?: string,
): Promise<ProviderConfig | null> {
  // 1. Try database-stored credentials first (admin-entered via settings UI)
  if (businessId) {
    const dbConfig = await getIntegrationConfig(businessId, provider);
    if (dbConfig) {
      return buildProviderConfig(provider, dbConfig.clientId, dbConfig.clientSecret, dbConfig.redirectUri ?? undefined, dbConfig.environment ?? undefined);
    }
  }

  // 2. Fall back to environment variables (backwards-compatible)
  return getEnvProviderConfig(provider);
}

/**
 * Build a ProviderConfig from explicit credentials (DB or env vars).
 */
function buildProviderConfig(
  provider: OAuthProvider,
  clientId: string,
  clientSecret: string,
  redirectUriOverride?: string,
  _environment?: string, // QBO sandbox/production only selects the API base, not these URLs
): ProviderConfig | null {
  if (!clientId || !clientSecret) return null;

  switch (provider) {
    case "xero":
      return {
        authorizeUrl: "https://login.xero.com/identity/connect/authorize",
        tokenUrl: "https://identity.xero.com/connect/token",
        scopes: [
          "openid",
          "profile",
          "email",
          "accounting.contacts.read",
          "accounting.transactions.read",
          // Push sync (QM → Xero) — write scopes; existing connections must
          // re-consent before Phase C.1 push is used (behind xeroPushEnabled).
          "accounting.contacts.write",
          "accounting.transactions.write",
          "accounting.settings.read",
          "accounting.reports.read",
          "accounting.journals.read",
          "accounting.attachments.read",
          "files.read",
        ],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/xero/callback`,
      };
    case "quickbooks":
      // The Intuit authorize/token URLs are identical for sandbox and
      // production — environment only selects the API base (see
      // getQbApiBase in src/server/import/quickbooks.ts).
      return {
        authorizeUrl: "https://appcenter.intuit.com/connect/oauth2",
        tokenUrl: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
        scopes: ["com.intuit.quickbooks.accounting"],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/quickbooks/callback`,
      };
    case "freeagent":
      return {
        authorizeUrl: "https://api.freeagent.com/v2/approve_app",
        tokenUrl: "https://api.freeagent.com/v2/token_endpoint",
        scopes: ["full_access"],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/freeagent/callback`,
      };
  }
}

/**
 * Read provider config from environment variables only (sync, backwards-compatible).
 */
function getEnvProviderConfig(provider: OAuthProvider): ProviderConfig | null {
  switch (provider) {
    case "xero":
      if (!env.xeroClientId || !env.xeroClientSecret) return null;
      return buildProviderConfig(provider, env.xeroClientId, env.xeroClientSecret, env.xeroRedirectUri || undefined);
    case "quickbooks":
      if (!env.quickbooksClientId || !env.quickbooksClientSecret) return null;
      return buildProviderConfig(provider, env.quickbooksClientId, env.quickbooksClientSecret, env.quickbooksRedirectUri || undefined, env.quickbooksEnvironment || undefined);
    case "freeagent":
      if (!env.freeagentClientId || !env.freeagentClientSecret) return null;
      return buildProviderConfig(provider, env.freeagentClientId, env.freeagentClientSecret, env.freeagentRedirectUri || undefined);
  }
}

// ---------------------------------------------------------------------------
// OAuth state (CSRF) — signed, stateless, expiring
// ---------------------------------------------------------------------------
//
// The state parameter is an HMAC-signed token binding {businessId, provider,
// nonce, expiry} to this deployment's BETTER_AUTH_SECRET. Verification is
// constant-time, fails on tamper/expiry/mismatch, and requires no DB writes
// (the previous implementation used SQLite-dialect SQL that threw on
// Postgres and never value-compared the state — audit A-03).

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function oauthStateKey(): Buffer {
  return createHash("sha256").update(`${env.authSecret}:oauth-state`).digest();
}

function signStatePayload(payload: string): string {
  return createHmac("sha256", oauthStateKey()).update(payload).digest("base64url");
}

/**
 * Create a signed OAuth state token for a business + provider.
 */
export function createOAuthState(businessId: string, provider: OAuthProvider): string {
  const payload = Buffer.from(
    JSON.stringify({
      b: businessId,
      p: provider,
      n: randomBytes(16).toString("base64url"),
      e: Date.now() + OAUTH_STATE_TTL_MS,
    }),
  ).toString("base64url");
  return `${payload}.${signStatePayload(payload)}`;
}

/**
 * Verify a signed OAuth state token. Throws on missing/tampered/expired
 * state or when the state was issued for a different business/provider.
 */
export function verifyOAuthState(
  businessId: string,
  provider: OAuthProvider,
  state: string,
): void {
  const sep = state.lastIndexOf(".");
  if (sep <= 0) {
    throw new Error("Invalid or expired OAuth state. Please try again.");
  }
  const payload = state.slice(0, sep);
  const signature = state.slice(sep + 1);

  const expected = signStatePayload(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid or expired OAuth state. Please try again.");
  }

  let parsed: { b?: string; p?: string; e?: number };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new Error("Invalid or expired OAuth state. Please try again.");
  }

  if (parsed.b !== businessId || parsed.p !== provider) {
    throw new Error("Invalid or expired OAuth state. Please try again.");
  }
  if (typeof parsed.e !== "number" || parsed.e < Date.now()) {
    throw new Error("OAuth state expired. Please try again.");
  }
}

// ---------------------------------------------------------------------------
// OAuth authorization URL generation
// ---------------------------------------------------------------------------

/**
 * Generate the authorization URL for a provider.
 * The state parameter is a signed token verified on callback.
 */
export async function createAuthorizationUrl(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) {
    throw new Error(`${provider} is not configured. Set the required environment variables.`);
  }

  const state = createOAuthState(businessId, provider);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes.join(" "),
    state,
  });

  // Xero-specific: add audience parameter
  if (provider === "xero") {
    params.set("audience", "api://accounting");
  }

  return `${config.authorizeUrl}?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// Token exchange — exchange authorization code for access/refresh tokens
// ---------------------------------------------------------------------------

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
  // Xero-specific
  id_token?: string;
  // QuickBooks-specific
  realmId?: string;
}

/**
 * Exchange an authorization code for access and refresh tokens.
 * Stores the encrypted tokens in the OAuthConnection table.
 */
export async function exchangeCodeForTokens(
  businessId: string,
  provider: OAuthProvider,
  code: string,
  state: string,
): Promise<{ providerUserId: string }> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) throw new Error(`${provider} is not configured`);

  // Verify the signed state (CSRF protection) before exchanging the code.
  // Throws on tamper, expiry, or business/provider mismatch.
  verifyOAuthState(businessId, provider, state);

  // Exchange code for tokens
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });

  // Xero uses Basic auth, QuickBooks uses Basic auth, FreeAgent uses POST body
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (provider === "xero" || provider === "quickbooks") {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    headers["Authorization"] = `Basic ${credentials}`;
  }

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers,
    body: provider === "freeagent"
      ? new URLSearchParams({
          ...Object.fromEntries(body),
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }).toString()
      : body.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token exchange failed for ${provider}: ${error}`);
  }

  const tokens: TokenResponse = await response.json();

  // Get provider-specific user/tenant ID
  let providerUserId = "";

  if (provider === "xero") {
    // Fetch tenant connections to get the Xero tenant ID
    const tenantRes = await fetch("https://api.xero.com/connections", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (tenantRes.ok) {
      const tenants = await tenantRes.json() as Array<{ tenantId: string }>;
      providerUserId = tenants[0]?.tenantId ?? "";
    }
  } else if (provider === "quickbooks") {
    providerUserId = tokens.realmId ?? "";
  } else if (provider === "freeagent") {
    // Fetch current user to get the user URL as providerUserId
    const userRes = await fetch("https://api.freeagent.com/v2/users/whoami", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (userRes.ok) {
      const userData = await userRes.json() as { user: { url: string } };
      providerUserId = userData.user?.url ?? "";
    }
  }

  // Calculate expiry
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

  // Upsert the connection with encrypted tokens
  const encryptedAccess = encrypt(tokens.access_token);
  const encryptedRefresh = encrypt(tokens.refresh_token);

  await db.oAuthConnection.upsert({
    where: {
      businessId_provider: { businessId, provider },
    },
    create: {
      businessId,
      provider,
      providerUserId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
      scope: tokens.scope ?? config.scopes.join(" "),
    },
    update: {
      providerUserId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
      scope: tokens.scope ?? config.scopes.join(" "),
    },
  });

  return { providerUserId };
}

// ---------------------------------------------------------------------------
// Token refresh — refresh an expired access token
// ---------------------------------------------------------------------------

/**
 * Refresh an expired access token. Updates the stored tokens.
 * Returns the new access token.
 */
export async function refreshAccessToken(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) throw new Error(`${provider} is not configured`);

  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
  });

  if (!connection) throw new Error(`No ${provider} connection found for this business`);

  const refreshToken = decrypt(connection.refreshToken);

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (provider === "xero" || provider === "quickbooks") {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    headers["Authorization"] = `Basic ${credentials}`;
  }

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers,
    body: provider === "freeagent"
      ? new URLSearchParams({
          ...Object.fromEntries(body),
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }).toString()
      : body.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed for ${provider}: ${error}`);
  }

  const tokens: TokenResponse = await response.json();

  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
  const encryptedAccess = encrypt(tokens.access_token);
  const encryptedRefresh = encrypt(tokens.refresh_token);

  await db.oAuthConnection.update({
    where: { businessId_provider: { businessId, provider } },
    data: {
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
    },
  });

  return tokens.access_token;
}

// ---------------------------------------------------------------------------
// Get a valid access token (refreshes if expired)
// ---------------------------------------------------------------------------

/**
 * Get a valid access token for the given provider.
 * Automatically refreshes if the token is expired or about to expire.
 */
export async function getValidAccessToken(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
  });

  if (!connection) {
    throw new Error(
      `No ${provider} connection found. Please connect your ${provider} account first.`,
    );
  }

  // Check if token is expired or about to expire (5-minute buffer)
  const bufferMs = 5 * 60 * 1000;
  if (connection.expiresAt.getTime() < Date.now() + bufferMs) {
    return refreshAccessToken(businessId, provider);
  }

  return decrypt(connection.accessToken);
}

// ---------------------------------------------------------------------------
// Connection status
// ---------------------------------------------------------------------------

export interface ConnectionStatus {
  connected: boolean;
  provider: OAuthProvider;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string;
}

/**
 * Check the connection status for a provider.
 */
export async function getConnectionStatus(
  businessId: string,
  provider: OAuthProvider,
): Promise<ConnectionStatus> {
  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
    select: {
      providerUserId: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return {
    connected: !!connection,
    provider,
    providerUserId: connection?.providerUserId ?? "",
    expiresAt: connection?.expiresAt.toISOString() ?? null,
    connectedAt: connection?.createdAt.toISOString() ?? "",
  };
}

/**
 * Disconnect (delete) an OAuth connection.
 */
export async function disconnectProvider(
  businessId: string,
  provider: OAuthProvider,
): Promise<void> {
  await db.oAuthConnection.deleteMany({
    where: { businessId, provider },
  });
}
